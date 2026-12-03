const $ = (id) => document.getElementById(id);
const messagesEl = $("messages"), welcome = $("welcome"), promptEl = $("prompt");

let history = [], attachments = [], currentChatId = null, sessionTimer = null;
let recognition = null, liveActive = false, isSpeaking = false, autoListen = false;

const HISTORY_KEY = "ramgpt_history_v2", SESSION_KEY = "ramgpt_session_v2", FIVE_MIN = 5 * 60 * 1000;

function safeParse(v, f) {
  try { return JSON.parse(v) || f; } catch { return f; }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderMarkdown(raw) {
  let text = String(raw || "");
  const codeBlocks = [];
  text = text.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_m, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(`<pre><code class="lang-${escapeHtml(lang)}">${escapeHtml(code.trim())}</code></pre>`);
    return `@@CODEBLOCK_${idx}@@`;
  });

  // Convert Markdown tables into clean HTML tables
  const lines = text.split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    if (
      lines[i].includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+(\|[\s:-]+)+\|?\s*$/.test(lines[i + 1])
    ) {
      const headers = lines[i].split("|").map(s => s.trim()).filter(Boolean);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(lines[i].split("|").map(s => s.trim()).filter((_, idx, arr) => !(idx === 0 && lines[i].trim().startsWith("|") && arr.length > headers.length)));
        i++;
      }
      const ths = headers.map(h => `<th>${formatInline(h)}</th>`).join("");
      const trs = rows.map(r => `<tr>${r.map(c => `<td>${formatInline(c)}</td>`).join("")}</tr>`).join("");
      out.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
    } else {
      out.push(lines[i]);
      i++;
    }
  }

  let html = out.join("\n")
    .split(/\n{2,}/)
    .map(block => {
      const trimmed = block.trim();
      if (!trimmed) return "";
      if (trimmed.startsWith("<table>") || /^@@CODEBLOCK_\d+@@$/.test(trimmed)) return trimmed;
      return `<p>${formatInline(trimmed).replace(/\n/g, "<br>")}</p>`;
    })
    .filter(Boolean)
    .join("");

  html = html.replace(/@@CODEBLOCK_(\d+)@@/g, (_m, idx) => codeBlocks[Number(idx)] || "");
  return html;
}

function formatInline(s) {
  let out = escapeHtml(s);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

function saveSession() {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ history, updated: Date.now(), chatId: currentChatId }));
}

function saveHistory() {
  if (!history.length) return;
  const all = safeParse(localStorage.getItem(HISTORY_KEY), []);
  const id = currentChatId || "chat-" + Date.now();
  currentChatId = id;
  const first = history.find(x => x.role === "user");
  const title = (typeof first?.content === "string" ? first.content : "New chat").slice(0, 48);
  const item = { id, title, updated: Date.now(), messages: history };
  const i = all.findIndex(x => x.id === id);
  if (i >= 0) all[i] = item;
  else all.unshift(item);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(all.slice(0, 60)));
  renderHistory();
}

function renderHistory() {
  const list = $("historyList");
  list.innerHTML = "";
  safeParse(localStorage.getItem(HISTORY_KEY), []).forEach(item => {
    const b = document.createElement("button");
    b.className = "history-item";
    b.textContent = item.title || "Chat";
    b.onclick = () => loadChat(item.id);
    list.append(b);
  });
}

function messageText(c) {
  return typeof c === "string"
    ? c
    : Array.isArray(c)
      ? c.filter(x => x.type === "text").map(x => x.text).join(" ") || "Attachment"
      : "";
}

function addMessage(role, content, { isError = false, withSpeech = true, imageUrl = null, mediaPreview = null } = {}) {
  welcome.classList.add("hidden");
  const row = document.createElement("div");
  row.className = `message ${role}${isError ? " error" : ""}`;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "Y" : "R";

  const wrap = document.createElement("div");
  wrap.className = "message-wrap";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  if (role === "assistant") {
    bubble.innerHTML = renderMarkdown(messageText(content));
  } else {
    bubble.textContent = messageText(content);
  }

  if (Array.isArray(mediaPreview)) {
    mediaPreview.forEach(item => {
      if (item.mime?.startsWith("image/")) {
        const img = document.createElement("img");
        img.src = item.url;
        img.alt = item.name || "Uploaded image";
        bubble.append(img);
      } else if (item.mime?.startsWith("video/")) {
        const vid = document.createElement("video");
        vid.src = item.url;
        vid.controls = true;
        bubble.append(vid);
      }
    });
  }

  if (imageUrl) {
    const img = document.createElement("img");
    img.src = imageUrl;
    img.alt = "Generated image";
    bubble.append(img);
  }

  wrap.append(bubble);

  if (role === "assistant" && withSpeech) {
    const speak = document.createElement("button");
    speak.className = "speak-btn";
    speak.textContent = "🔊 Listen";
    speak.onclick = () => speakText(messageText(content));
    wrap.append(speak);
  }

  row.append(avatar, wrap);
  messagesEl.append(row);
  row.scrollIntoView({ block: "end", behavior: "smooth" });
  return { row, bubble, wrap };
}

function speakText(text, done) {
  if (!("speechSynthesis" in window)) {
    setLiveStatus("Speech playback is unavailable in this browser.");
    done?.();
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = navigator.language || "hi-IN";
  u.rate = 1;
  u.onstart = () => { isSpeaking = true; setLiveStatus("RAM GPT is speaking…"); };
  u.onend = () => { isSpeaking = false; done?.(); };
  u.onerror = () => { isSpeaking = false; done?.(); };
  speechSynthesis.speak(u);
}

function setLiveStatus(t) {
  $("liveStatus").textContent = t;
  $("overlayLiveStatus").textContent = t;
  $("assistantStatus").textContent = t;
}

function resetSessionIfExpired() {
  const s = safeParse(localStorage.getItem(SESSION_KEY), null);
  if (s && Date.now() - s.updated <= FIVE_MIN) {
    history = s.history || [];
    currentChatId = s.chatId || null;
    renderMessages();
  } else if (s?.history?.length) {
    history = s.history;
    currentChatId = s.chatId;
    saveHistory();
    history = [];
    currentChatId = null;
    localStorage.removeItem(SESSION_KEY);
  }
}

function touchSession() {
  saveSession();
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(() => {
    if (history.length) {
      saveHistory();
      history = [];
      currentChatId = null;
      localStorage.removeItem(SESSION_KEY);
      messagesEl.innerHTML = "";
      welcome.classList.remove("hidden");
    }
  }, FIVE_MIN);
}

function renderMessages() {
  messagesEl.innerHTML = "";
  history.forEach(m => addMessage(m.role, m.content, { withSpeech: false }));
  welcome.classList.toggle("hidden", history.length > 0);
}

function loadChat(id) {
  const x = safeParse(localStorage.getItem(HISTORY_KEY), []).find(v => v.id === id);
  if (!x) return;
  history = x.messages || [];
  currentChatId = x.id;
  renderMessages();
  touchSession();
  $("sidebar").classList.remove("open");
}

async function readAttachments() {
  const out = [];
  for (const f of attachments) {
    if (f.type?.startsWith("image/")) {
      const data = f.dataUrl || await new Promise((ok, no) => {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.onerror = no;
        r.readAsDataURL(f);
      });
      out.push({ type: "image", name: f.name, mime: f.type, data, url: data });
    } else if (f.type?.startsWith("video/")) {
      const url = f.previewUrl || URL.createObjectURL(f);
      out.push({ type: "video", name: f.name, mime: f.type, sizeMB: (f.size / (1024 * 1024)).toFixed(2), url });
    } else if (f.type?.startsWith("text/") || /\.(txt|md|csv|json|js|html|css|cpp|py|java|kt)$/i.test(f.name)) {
      out.push({ type: "text", name: f.name, text: (await f.text()).slice(0, 30000) });
    } else {
      out.push({ type: "file", name: f.name, mime: f.type || "application/octet-stream" });
    }
  }
  return out;
}

async function captureScreenShare() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    addMessage("assistant", "Bhai, is browser mein screen share support nahi hai. Chrome ya desktop/supported browser try karo!", { withSpeech: false });
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const track = stream.getVideoTracks()[0];
    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    await video.play();

    // Wait briefly so frame renders
    await new Promise(r => setTimeout(r, 350));
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.8);

    track.stop();
    stream.getTracks().forEach(t => t.stop());

    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], `screen-${Date.now()}.jpg`, { type: "image/jpeg" });
    file.dataUrl = dataUrl;
    file.previewUrl = dataUrl;
    attachments.push(file);
    renderAttachmentTray();
    promptEl.focus();
  } catch (err) {
    addMessage("assistant", `Screen share cancel ya block ho gaya: ${err.message}`, { withSpeech: false });
  }
}

async function sendMessage(text, { fromLive = false } = {}) {
  text = (text || "").trim();
  if (!text && !attachments.length) return;

  const files = await readAttachments();
  const parts = [];
  const previews = [];

  if (text) parts.push({ type: "text", text });
  files.forEach(f => {
    if (f.type === "image") {
      parts.push({ type: "image_url", image_url: { url: f.data } });
      previews.push({ mime: f.mime, url: f.url, name: f.name });
    } else if (f.type === "video") {
      parts.push({ type: "text", text: `[Attached video: ${f.name} (${f.sizeMB || "?"} MB)]` });
      previews.push({ mime: f.mime, url: f.url, name: f.name });
    } else if (f.type === "text") {
      parts.push({ type: "text", text: `[Attached file: ${f.name}]\n${f.text}` });
    } else {
      parts.push({ type: "text", text: `[Attached file: ${f.name} (${f.mime})]` });
    }
  });

  const userContent = parts.length === 1 && parts[0].type === "text" ? parts[0].text : parts;
  addMessage("user", text || "Attachment bheja hai", { withSpeech: false, mediaPreview: previews });
  history.push({ role: "user", content: userContent });

  $("panelTranscript").textContent = text || "Attachment sent";
  promptEl.value = "";
  promptEl.style.height = "auto";
  attachments = [];
  renderAttachmentTray();
  $("sendBtn").disabled = true;

  const loading = addMessage("assistant", "Soch raha hoon…", { withSpeech: false });

  try {
    const r = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "AI request failed");

    const replyText = d.reply || "Arre yaar, jawab nahi ban paya. Ek baar phir try karo!";
    loading.bubble.innerHTML = renderMarkdown(replyText);

    if (d.imageUrl) {
      const img = document.createElement("img");
      img.src = d.imageUrl;
      img.alt = "Generated AI image";
      loading.bubble.append(img);
    }

    history.push({ role: "assistant", content: replyText });

    const listen = document.createElement("button");
    listen.className = "speak-btn";
    listen.textContent = "🔊 Listen";
    listen.onclick = () => speakText(replyText);
    loading.wrap.append(listen);

    $("panelTranscript").textContent = replyText;
    touchSession();
    saveHistory();

    if (fromLive && liveActive) {
      speakText(replyText, () => {
        if (liveActive && autoListen) startRecognition(true);
      });
    }
  } catch (e) {
    loading.bubble.textContent = e.message;
    loading.row.classList.add("error");
    $("panelTranscript").textContent = e.message;
    setLiveStatus("Connection mein dikkat aayi.");
  } finally {
    $("sendBtn").disabled = false;
    touchSession();
  }
}

$("sendBtn").onclick = () => sendMessage(promptEl.value);
promptEl.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage(promptEl.value);
  }
});
promptEl.addEventListener("input", () => {
  promptEl.style.height = "auto";
  promptEl.style.height = Math.min(promptEl.scrollHeight, 150) + "px";
});

document.querySelectorAll(".suggestion").forEach(b => {
  b.onclick = () => sendMessage(b.dataset.prompt);
});

function resetChat() {
  if (history.length) saveHistory();
  history = [];
  currentChatId = null;
  messagesEl.innerHTML = "";
  welcome.classList.remove("hidden");
  localStorage.removeItem(SESSION_KEY);
  touchSession();
}

$("newChat").onclick = resetChat;
$("topNewChat").onclick = resetChat;
$("openSidebar").onclick = () => $("sidebar").classList.add("open");
$("closeSidebar").onclick = () => $("sidebar").classList.remove("open");

function showView(v) {
  ["chat", "image", "code"].forEach(x => $(x + "View").classList.toggle("hidden", x !== v));
  $("composerWrap").classList.toggle("hidden", v !== "chat");
  document.querySelectorAll(".side-item").forEach(b => b.classList.toggle("active", b.dataset.view === v));
  $("sidebar").classList.remove("open");
}

document.querySelectorAll(".side-item").forEach(b => {
  b.onclick = () => showView(b.dataset.view);
});

$("attachBtn").onclick = () => $("attachMenu").classList.toggle("hidden");

document.querySelectorAll("[data-attach]").forEach(b => {
  b.onclick = () => {
    const t = b.dataset.attach;
    $("attachMenu").classList.add("hidden");
    if (t === "screen") return captureScreenShare();
    if (t === "camera") $("cameraInput").click();
    else {
      $("fileInput").accept = t === "photos" ? "image/*" : t === "video" ? "video/*" : "*/*";
      $("fileInput").click();
    }
  };
});

["fileInput", "cameraInput"].forEach(id => {
  $(id).onchange = e => {
    const picked = Array.from(e.target.files || []);
    picked.forEach(f => {
      if (f.type?.startsWith("video/")) f.previewUrl = URL.createObjectURL(f);
    });
    attachments.push(...picked);
    renderAttachmentTray();
    e.target.value = "";
  };
});

function renderAttachmentTray() {
  const tray = $("attachmentTray");
  tray.innerHTML = "";
  attachments.forEach((f, i) => {
    const chip = document.createElement("span");
    chip.className = "attachment-chip";
    chip.textContent = f.name;
    const x = document.createElement("button");
    x.textContent = "×";
    x.onclick = () => {
      if (f.previewUrl && f.type?.startsWith("video/")) URL.revokeObjectURL(f.previewUrl);
      attachments.splice(i, 1);
      renderAttachmentTray();
    };
    chip.append(x);
    tray.append(chip);
  });
}

function startRecognition(live = false) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    setLiveStatus("Is browser mein voice recognition support nahi hai. Chrome try karo.");
    return false;
  }
  try {
    recognition = new SR();
    recognition.lang = navigator.language || "hi-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    let finalText = "";
    recognition.onstart = () => setLiveStatus("Sun raha hoon… bolo bhai");
    recognition.onresult = e => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      const t = (finalText + " " + interim).trim();
      $("panelTranscript").textContent = t || "Sun raha hoon…";
      $("overlayTranscript").textContent = t || "Sun raha hoon…";
    };
    recognition.onerror = e => {
      if (e.error !== "no-speech") setLiveStatus("Mic error: " + e.error);
    };
    recognition.onend = () => {
      recognition = null;
      const t = finalText.trim();
      if (t) {
        if (live && liveActive) sendMessage(t, { fromLive: true });
        else {
          promptEl.value = t;
          promptEl.focus();
          setLiveStatus("Awaaz capture ho gayi. Send dabao!");
        }
      } else if (live && liveActive && !isSpeaking) {
        setLiveStatus("Kuch sunaayi nahi diya. Mic dabakar phir bolo.");
      }
    };
    recognition.start();
    return true;
  } catch (e) {
    setLiveStatus("Mic start nahi ho paya: " + e.message);
    return false;
  }
}

$("voiceBtn").onclick = () => startRecognition(false);
$("liveVoiceBtn").onclick = () => openLiveAssistant();
$("openAssistant").onclick = () => openLiveAssistant();

function openLiveAssistant() {
  toggleAssistant(true);
  $("liveOverlay").classList.remove("hidden");
  startLive();
}

function startLive() {
  liveActive = true;
  autoListen = true;
  $("startLive").disabled = true;
  $("stopLive").disabled = false;
  $("overlayMic").classList.add("listening");
  setLiveStatus("Voice mode chalu ho raha hai…");
  startRecognition(true);
}

function stopLive() {
  liveActive = false;
  autoListen = false;
  if (recognition) { try { recognition.stop(); } catch {} }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  isSpeaking = false;
  $("startLive").disabled = false;
  $("stopLive").disabled = true;
  $("overlayMic").classList.remove("listening");
  setLiveStatus("Voice session band ho gaya");
}

$("startLive").onclick = startLive;
$("stopLive").onclick = stopLive;
$("overlayMic").onclick = () => {
  if (!liveActive) { startLive(); return; }
  if (recognition) { try { recognition.stop(); } catch {} }
  else startRecognition(true);
};
$("overlayEnd").onclick = () => { stopLive(); $("liveOverlay").classList.add("hidden"); };
$("closeLiveOverlay").onclick = () => { $("liveOverlay").classList.add("hidden"); if (liveActive) stopLive(); };
$("hideAssistant").onclick = $("collapseAssistant").onclick = () => {
  toggleAssistant(false);
  $("liveOverlay").classList.add("hidden");
  if (liveActive) stopLive();
};
$("scrim").onclick = () => { $("sidebar").classList.remove("open"); toggleAssistant(false); };

function toggleAssistant(open) {
  $("assistantPanel").classList.toggle("open", open);
  $("assistantPanel").setAttribute("aria-hidden", String(!open));
  $("scrim").classList.toggle("show", open && innerWidth <= 850);
}

$("generateImage").onclick = async () => {
  const p = $("imagePrompt").value.trim();
  if (!p) return;
  const out = $("imageResult");
  out.textContent = "Image bana raha hoon…";
  $("generateImage").disabled = true;
  try {
    const r = await fetch("/api/image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: p })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Image generation failed");
    out.innerHTML = "";
    if (d.imageUrl || d.imageBase64) {
      const img = document.createElement("img");
      img.src = d.imageUrl || "data:image/png;base64," + d.imageBase64;
      img.alt = "Generated image";
      out.append(img);
    } else {
      out.textContent = "Koi image wapas nahi aayi.";
    }
  } catch (e) {
    out.textContent = e.message;
  } finally {
    $("generateImage").disabled = false;
  }
};

document.querySelectorAll("[data-code]").forEach(b => {
  b.onclick = () => {
    $("codePrompt").value = `Please help me with ${b.dataset.code}: `;
    $("codePrompt").focus();
  };
});

$("askCode").onclick = () => {
  const t = $("codePrompt").value.trim();
  if (t) {
    showView("chat");
    sendMessage("Act as my coding assistant. " + t);
  }
};

fetch("/api/health")
  .then(r => r.json())
  .then(d => {
    $("serverStatus").textContent = d.configured
      ? (d.hfConfigured ? "Server online · HF ready" : "Server online · Chat ready")
      : "Server online · AI setup needed";
  })
  .catch(() => { $("serverStatus").textContent = "Server connection unavailable"; });

resetSessionIfExpired();
renderHistory();

document.addEventListener("visibilitychange", () => {
  if (document.hidden) saveSession();
  else { resetSessionIfExpired(); touchSession(); }
});
window.addEventListener("pagehide", () => {
  if (history.length) { saveHistory(); saveSession(); }
});
