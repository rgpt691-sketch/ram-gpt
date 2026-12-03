(() => {
  const ONE_MIN = 60 * 1000;
  const SESSION_KEY = "ram_gpt_session_v1";
  const HISTORY_KEY = "ram_gpt_history_v1";

  let history = []; // { role, content: string, imageUrl?: string }
  let currentChatId = null;
  let inactivityTimer = null;
  let isSending = false;

  // Speech state
  let speechChunks = [];
  let speechChunkIndex = 0;
  let speechToken = 0; // purane utterance ke events ignore karne ke liye
  let isSpeaking = false;
  let isSpeechPaused = false;
  let activeSpeechText = "";

  const $ = (id) => document.getElementById(id);

  const messagesEl = $("messages");
  const welcomeEl = $("welcome");
  const promptInput = $("promptInput") || $("messageInput") || $("chatInput");
  const sendBtn = $("sendBtn");
  const attachMenu = $("attachMenu");
  const openAttachBtn = $("openAttachBtn") || $("attachBtn") || $("plusBtn");
  const closeAttachBtn = $("closeAttachMenu");
  const photoInput = $("photoInput");
  const videoInput = $("videoInput");
  const photoBtn = $("photoBtn");
  const videoBtn = $("videoBtn");
  const micBtn = $("micBtn");
  const listenBtn = $("listenBtn") || $("voiceBtn");
  const soundPopup = $("soundPopup") || $("voicePopup");
  const stopSoundBtn = $("stopSoundBtn") || $("stopVoiceBtn");
  const resumeSoundBtn = $("resumeSoundBtn") || $("resumeVoiceBtn");

  let pendingImageDataUrl = null;
  let previewEl = null;

  // ---------- Helpers ----------
  function safeParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  // localStorage full ho jaye to app crash na ho
  function safeSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (_e) {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      localStorage.removeItem(key);
    } catch (_e) {}
  }

  function safeGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (_e) {
      return null;
    }
  }

  // Storage mein sirf text jata hai; bhaari base64 images nahi
  function messagesForStorage(list) {
    return list.map((m) => {
      const out = { role: m.role, content: m.content };
      if (m.imageUrl && !String(m.imageUrl).startsWith("data:")) out.imageUrl = m.imageUrl;
      else if (m.imageUrl) out.hadImage = true;
      return out;
    });
  }

  function detectLanguageCode(text) {
    const t = String(text || "");
    if (/[\u0980-\u09FF]/.test(t)) return "bn-IN";
    if (/[\u0900-\u097F]/.test(t)) return "hi-IN";
    return "en-IN";
  }

  function wantsImageGeneration(text) {
    const t = String(text || "").toLowerCase();
    return (
      /(image|photo|picture|pic|tasveer|tasvir|फोटो|तस्वीर|इमेज)\s.*(bana|banao|banado|bana do|generate|create|draw|बना)/i.test(t) ||
      /(generate|create|draw|make|bana|banao)\s.*(image|photo|picture|pic|tasveer|tasvir|फोटो|तस्वीर|इमेज)/i.test(t)
    );
  }

  // ---------- Speech ----------
  function splitTextForSpeech(text) {
    const clean = String(text || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/[#*_`>~-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return [];
    const parts = clean.match(/[^.!?।]+[.!?।]*(\s+|$)/g) || [clean];
    const chunks = [];
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (trimmed.length <= 220) {
        chunks.push(trimmed);
      } else {
        for (let i = 0; i < trimmed.length; i += 220) {
          chunks.push(trimmed.slice(i, i + 220).trim());
        }
      }
    }
    return chunks;
  }

  function updateSoundPopupUI() {
    if (soundPopup) {
      soundPopup.classList.toggle("hidden", !isSpeaking && !isSpeechPaused);
      soundPopup.style.display = isSpeaking || isSpeechPaused ? "" : "none";
    }
    if (resumeSoundBtn) {
      resumeSoundBtn.disabled = !isSpeechPaused || !speechChunks.length;
    }
  }

  function stopSpeechCompletely(resetIndex = false) {
    speechToken += 1;
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_e) {}
    isSpeaking = false;
    isSpeechPaused = false;
    if (resetIndex) {
      speechChunks = [];
      speechChunkIndex = 0;
      activeSpeechText = "";
    }
    updateSoundPopupUI();
  }

  function speakFromCurrentChunk() {
    if (!window.speechSynthesis) return;
    if (speechChunkIndex >= speechChunks.length) {
      stopSpeechCompletely(true);
      return;
    }

    speechToken += 1;
    const myToken = speechToken;

    const chunkText = speechChunks[speechChunkIndex];
    isSpeaking = true;
    isSpeechPaused = false;
    updateSoundPopupUI();

    const utter = new SpeechSynthesisUtterance(chunkText);
    utter.lang = detectLanguageCode(chunkText);
    utter.rate = 1.0;

    const next = () => {
      if (myToken !== speechToken || isSpeechPaused) return; // purana event, ignore
      speechChunkIndex += 1;
      if (speechChunkIndex < speechChunks.length) speakFromCurrentChunk();
      else stopSpeechCompletely(true);
    };
    utter.onend = next;
    utter.onerror = next;

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  }

  function startSpeech(text) {
    const chunks = splitTextForSpeech(text);
    if (!chunks.length) return;
    stopSpeechCompletely(true);
    activeSpeechText = text;
    speechChunks = chunks;
    speechChunkIndex = 0;
    speakFromCurrentChunk();
  }

  function pauseSpeechAtChunk() {
    if (!isSpeaking && !isSpeechPaused) return;
    isSpeechPaused = true;
    isSpeaking = false;
    speechToken += 1;
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_e) {}
    updateSoundPopupUI();
  }

  function resumeSpeechFromChunk() {
    if (!speechChunks.length) {
      const txt = getLastAssistantText() || activeSpeechText;
      if (txt) startSpeech(txt);
      return;
    }
    if (speechChunkIndex >= speechChunks.length) speechChunkIndex = 0;
    speakFromCurrentChunk();
  }

  function getLastAssistantText() {
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (history[i].role === "assistant" && typeof history[i].content === "string") {
        return history[i].content;
      }
    }
    return "Namaste, main RAM AI hoon!";
  }

  // ---------- Session / History ----------
  function archiveCurrentChatToHistory() {
    if (!Array.isArray(history) || !history.length) return;
    const all = safeParse(safeGet(HISTORY_KEY), []);
    const id = currentChatId || "chat-" + Date.now();
    currentChatId = id;

    const firstUser = history.find((x) => x.role === "user");
    const titleText = firstUser?.content || "Saved chat";

    const item = {
      id,
      title: String(titleText).slice(0, 48) || "Chat",
      updated: Date.now(),
      messages: messagesForStorage(history)
    };

    const idx = all.findIndex((x) => x.id === id);
    if (idx >= 0) all[idx] = item;
    else all.unshift(item);

    // Jagah kam pade to purani chats kaat do
    let list = all.slice(0, 60);
    while (list.length && !safeSet(HISTORY_KEY, JSON.stringify(list))) {
      list = list.slice(0, Math.floor(list.length / 2));
    }
  }

  function clearPreview() {
    pendingImageDataUrl = null;
    if (photoInput) photoInput.value = "";
    if (videoInput) videoInput.value = "";
    if (previewEl) previewEl.style.display = "none";
  }

  function clearActiveChatView() {
    stopSpeechCompletely(true);
    history = [];
    currentChatId = null;
    clearPreview();
    safeRemove(SESSION_KEY);
    if (messagesEl) messagesEl.innerHTML = "";
    if (welcomeEl) welcomeEl.classList.remove("hidden");
  }

  function saveSession(lastActive = Date.now()) {
    if (!history.length && !currentChatId) {
      safeRemove(SESSION_KEY);
      return;
    }
    safeSet(
      SESSION_KEY,
      JSON.stringify({
        history: messagesForStorage(history),
        chatId: currentChatId,
        lastActive
      })
    );
  }

  function scheduleOneMinuteClear() {
    clearTimeout(inactivityTimer);
    if (!history.length) return;
    inactivityTimer = setTimeout(() => {
      const s = safeParse(safeGet(SESSION_KEY), null);
      const lastActive = s?.lastActive || 0;
      if (history.length && Date.now() - lastActive >= ONE_MIN) {
        archiveCurrentChatToHistory();
        clearActiveChatView();
      }
    }, ONE_MIN);
  }

  function touchSession() {
    saveSession(Date.now());
    scheduleOneMinuteClear();
  }

  // ---------- UI ----------
  function appendMessageBubble(role, text, imageUrl = null) {
    if (!messagesEl) return null;
    if (welcomeEl) welcomeEl.classList.add("hidden");

    const row = document.createElement("div");
    row.className = `msg ${role === "user" ? "user" : "assistant"}`;

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    if (imageUrl) {
      const img = document.createElement("img");
      img.src = imageUrl;
      img.alt = "Image";
      img.style.maxWidth = "260px";
      img.style.width = "100%";
      img.style.borderRadius = "12px";
      img.style.display = "block";
      img.style.marginBottom = text ? "8px" : "0";
      bubble.appendChild(img);
    }

    if (text) {
      const p = document.createElement("div");
      p.textContent = text;
      bubble.appendChild(p);
    }

    row.appendChild(bubble);
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return row;
  }

  function renderMessages() {
    if (!messagesEl) return;
    messagesEl.innerHTML = "";
    if (!history.length) {
      if (welcomeEl) welcomeEl.classList.remove("hidden");
      return;
    }
    if (welcomeEl) welcomeEl.classList.add("hidden");

    for (const msg of history) {
      const text = msg.hadImage ? `📷 ${msg.content || ""}`.trim() : msg.content;
      appendMessageBubble(msg.role, text, msg.imageUrl || null);
    }
  }

  // Photo preview (HTML mein kuch add karne ki zaroorat nahi)
  function ensurePreview() {
    if (previewEl || !promptInput) return;
    previewEl = document.createElement("div");
    previewEl.id = "imagePreview";
    previewEl.style.cssText =
      "display:none;align-items:center;gap:8px;padding:6px 10px;margin:4px 0;font-size:13px;";

    const thumb = document.createElement("img");
    thumb.style.cssText = "width:48px;height:48px;object-fit:cover;border-radius:8px;";
    thumb.alt = "Preview";

    const label = document.createElement("span");
    label.textContent = "Photo attached";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "✕";
    remove.setAttribute("aria-label", "Photo hatao");
    remove.style.cssText = "border:0;background:transparent;cursor:pointer;font-size:16px;";
    remove.addEventListener("click", clearPreview);

    previewEl.append(thumb, label, remove);
    const anchor = promptInput.parentElement || promptInput;
    anchor.parentElement
      ? anchor.parentElement.insertBefore(previewEl, anchor)
      : anchor.insertBefore(previewEl, promptInput);
  }

  function showPreview(dataUrl) {
    ensurePreview();
    if (!previewEl) return;
    previewEl.querySelector("img").src = dataUrl;
    previewEl.style.display = "flex";
  }

  // Photo chhoti karo taaki request bhaari na ho
  function resizeImage(file, maxSide = 1280, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("read failed"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(reader.result); // resize fail ho to original
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // Video se ek frame nikalo (AI video seedha nahi dekh sakta, frame dekh sakta hai)
  function grabVideoFrame(file, maxSide = 1280, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      const done = (fn, val) => {
        URL.revokeObjectURL(url);
        fn(val);
      };
      video.onerror = () => done(reject, new Error("video load failed"));
      video.onloadeddata = () => {
        const t = Math.min(1, (video.duration || 1) / 2);
        video.currentTime = t;
      };
      video.onseeked = () => {
        const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        done(resolve, canvas.toDataURL("image/jpeg", quality));
      };
      video.src = url;
    });
  }

  async function handlePickedFile(file) {
    if (!file) return;
    try {
      if (file.type.startsWith("image/")) {
        pendingImageDataUrl = await resizeImage(file);
      } else if (file.type.startsWith("video/")) {
        pendingImageDataUrl = await grabVideoFrame(file);
      } else {
        return;
      }
      showPreview(pendingImageDataUrl);
    } catch (_e) {
      pendingImageDataUrl = null;
      alert("Ye file open nahi ho payi. Doosri file try karo.");
    }
    if (attachMenu) attachMenu.classList.add("hidden");
  }

  function checkOneMinuteReturn() {
    const s = safeParse(safeGet(SESSION_KEY), null);
    if (!s || !Array.isArray(s.history) || !s.history.length) return;

    history = s.history;
    currentChatId = s.chatId || null;
    const elapsed = Date.now() - (s.lastActive || 0);

    if (elapsed <= ONE_MIN) {
      renderMessages();
      scheduleOneMinuteClear();
    } else {
      archiveCurrentChatToHistory();
      clearActiveChatView();
    }
  }

  // ---------- Sending ----------
  async function postJson(url, body) {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: resp.ok, data };
  }

  async function handleSend() {
    if (isSending) return;
    const rawText = promptInput ? String(promptInput.value || "").trim() : "";
    const imgToSend = pendingImageDataUrl;
    if (!rawText && !imgToSend) return;

    isSending = true;
    if (sendBtn) sendBtn.disabled = true;
    if (promptInput) promptInput.value = "";
    clearPreview();
    if (attachMenu) attachMenu.classList.add("hidden");

    const userText = rawText || "Is photo ko describe karo";
    const generate = !imgToSend && wantsImageGeneration(rawText);

    history.push({ role: "user", content: userText, imageUrl: imgToSend || undefined });
    appendMessageBubble("user", userText, imgToSend);
    touchSession();

    const placeholder = appendMessageBubble(
      "assistant",
      generate ? "Image ban rahi hai..." : "Soch raha hoon..."
    );

    try {
      let reply;
      let imageUrl = null;

      if (generate) {
        const { ok, data } = await postJson("/api/image", { prompt: rawText });
        if (!ok) {
          reply = data.error || "Image nahi ban payi.";
        } else {
          reply = "Ye lo teri image!";
          imageUrl = data.imageUrl || null;
        }
      } else {
        const payload = {
          messages: history.map((m) => ({ role: m.role, content: m.content })),
          image: imgToSend || undefined
        };
        const { ok, data } = await postJson("/api/chat", payload);
        reply = ok ? data.reply || "Done!" : data.error || "Request failed";
      }

      if (placeholder) placeholder.remove();
      history.push({ role: "assistant", content: reply, imageUrl: imageUrl || undefined });
      appendMessageBubble("assistant", reply, imageUrl);
    } catch (_err) {
      if (placeholder) placeholder.remove();
      const netMsg = "Network error, ek baar phir try karo.";
      history.push({ role: "assistant", content: netMsg });
      appendMessageBubble("assistant", netMsg);
    } finally {
      touchSession();
      isSending = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  function startMicInput() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Is browser mein mic support nahi hai. Chrome use karo.");
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = "hi-IN";
      rec.interimResults = false;
      rec.onresult = (event) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || "";
        if (transcript && promptInput) {
          promptInput.value = promptInput.value
            ? `${promptInput.value.trim()} ${transcript}`
            : transcript;
          promptInput.focus();
        }
      };
      rec.onerror = () => {};
      rec.start();
    } catch (_e) {}
  }

  // ---------- Events ----------
  function bindEvents() {
    try {
      ensurePreview();
    } catch (_e) {}

    if (sendBtn) {
      sendBtn.addEventListener("click", (e) => {
        e.preventDefault();
        handleSend();
      });
    }

    if (promptInput) {
      promptInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          handleSend();
        }
      });
      promptInput.addEventListener("input", () => {
        if (history.length) touchSession();
      });
    }

    if (openAttachBtn && attachMenu) {
      openAttachBtn.addEventListener("click", (e) => {
        e.preventDefault();
        attachMenu.classList.toggle("hidden");
      });
    }

    if (closeAttachBtn && attachMenu) {
      closeAttachBtn.addEventListener("click", (e) => {
        e.preventDefault();
        attachMenu.classList.add("hidden");
      });
    }

    // Menu ke buttons -> file picker kholo
    if (photoBtn && photoInput) {
      photoBtn.addEventListener("click", (e) => {
        e.preventDefault();
        photoInput.click();
      });
    }
    if (videoBtn && videoInput) {
      videoBtn.addEventListener("click", (e) => {
        e.preventDefault();
        videoInput.click();
      });
    }
    if (photoInput) {
      photoInput.addEventListener("change", () => handlePickedFile(photoInput.files && photoInput.files[0]));
    }
    if (videoInput) {
      videoInput.addEventListener("change", () => handlePickedFile(videoInput.files && videoInput.files[0]));
    }

    if (micBtn) {
      micBtn.addEventListener("click", (e) => {
        e.preventDefault();
        startMicInput();
      });
    }

    if (listenBtn) {
      listenBtn.addEventListener("click", (e) => {
        e.preventDefault();
        if (isSpeaking) pauseSpeechAtChunk();
        else if (isSpeechPaused) resumeSpeechFromChunk();
        else startSpeech(getLastAssistantText());
      });
    }

    if (stopSoundBtn) {
      stopSoundBtn.addEventListener("click", (e) => {
        e.preventDefault();
        pauseSpeechAtChunk();
      });
    }

    if (resumeSoundBtn) {
      resumeSoundBtn.addEventListener("click", (e) => {
        e.preventDefault();
        resumeSpeechFromChunk();
      });
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (history.length) saveSession(Date.now());
      } else {
        checkOneMinuteReturn();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    checkOneMinuteReturn();
  });
})();
