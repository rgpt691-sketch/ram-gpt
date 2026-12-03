(() => {
  const ONE_MIN = 60 * 1000;
  const SESSION_KEY = "ram_gpt_session_v1";
  const HISTORY_KEY = "ram_gpt_history_v1";

  let history = [];
  let currentChatId = null;
  let inactivityTimer = null;
  let isSending = false;
  let pendingImageDataUrl = null;

  let speechChunks = [];
  let speechChunkIndex = 0;
  let isSpeaking = false;
  let isSpeechPaused = false;
  let activeSpeechText = "";

  const $ = (id) => document.getElementById(id);

  function safeParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function getPromptInput() {
    return (
      $("promptInput") ||
      $("messageInput") ||
      $("chatInput") ||
      document.querySelector("input[type='text'], textarea")
    );
  }

  function getPhotoInput() {
    return $("photoInput") || document.querySelector("input[type='file']");
  }

  function updateAttachPreview(dataUrl) {
    const preview = $("attachPreview");
    if (!preview) return;
    if (!dataUrl) {
      preview.innerHTML = "";
      preview.classList.add("hidden");
      return;
    }
    preview.classList.remove("hidden");
    preview.innerHTML = `<img src="${dataUrl}" alt="Selected photo" style="max-height:72px;border-radius:8px;" /> <span>Photo ready</span>`;
  }

  function detectLanguageCode(text) {
    const t = String(text || "");
    if (/[\u0980-\u09FF]/.test(t)) return "bn-IN";
    if (/[\u0900-\u097F]/.test(t)) return "hi-IN";
    return "hi-IN";
  }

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
    const soundPopup = $("soundPopup") || $("voicePopup");
    const resumeSoundBtn = $("resumeSoundBtn") || $("resumeVoiceBtn");
    if (soundPopup) {
      soundPopup.classList.toggle("hidden", !isSpeaking && !isSpeechPaused);
      soundPopup.style.display = isSpeaking || isSpeechPaused ? "" : "none";
    }
    if (resumeSoundBtn) {
      resumeSoundBtn.disabled = !isSpeechPaused || !speechChunks.length;
    }
  }

  function stopSpeechCompletely(resetIndex = false) {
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
    const chunkText = speechChunks[speechChunkIndex];
    isSpeaking = true;
    isSpeechPaused = false;
    updateSoundPopupUI();

    const utter = new SpeechSynthesisUtterance(chunkText);
    utter.lang = detectLanguageCode(chunkText);
    utter.rate = 1.0;

    utter.onend = () => {
      if (isSpeechPaused) return;
      speechChunkIndex += 1;
      if (speechChunkIndex < speechChunks.length) speakFromCurrentChunk();
      else stopSpeechCompletely(true);
    };

    utter.onerror = () => {
      if (isSpeechPaused) return;
      speechChunkIndex += 1;
      if (speechChunkIndex < speechChunks.length) speakFromCurrentChunk();
      else stopSpeechCompletely(true);
    };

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
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_e) {}
    updateSoundPopupUI();
  }

  function resumeSpeechFromChunk() {
    if (!speechChunks.length) {
      const lastAssistant = [...history].reverse().find((m) => m.role === "assistant");
      const txt = typeof lastAssistant?.content === "string" ? lastAssistant.content : activeSpeechText;
      if (txt) startSpeech(txt);
      return;
    }
    if (speechChunkIndex >= speechChunks.length) speechChunkIndex = 0;
    speakFromCurrentChunk();
  }

  function getLastAssistantText() {
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (history[i].role === "assistant") {
        if (typeof history[i].content === "string") return history[i].content;
        if (Array.isArray(history[i].content)) {
          return history[i].content
            .filter((p) => p.type === "text")
            .map((p) => p.text)
            .join(" ");
        }
      }
    }
    return "Namaste bhai, main RAM GPT hoon!";
  }

  function archiveCurrentChatToHistory() {
    if (!history.length) return;
    const all = safeParse(localStorage.getItem(HISTORY_KEY), []);
    const id = currentChatId || "chat-" + Date.now();
    currentChatId = id;

    const firstUser = history.find((x) => x.role === "user");
    const titleText =
      typeof firstUser?.content === "string"
        ? firstUser.content
        : Array.isArray(firstUser?.content)
          ? firstUser.content.find((p) => p.type === "text")?.text || "Saved chat"
          : "Saved chat";

    const item = {
      id,
      title: String(titleText).slice(0, 48) || "Chat",
      updated: Date.now(),
      messages: history
    };

    const idx = all.findIndex((x) => x.id === id);
    if (idx >= 0) all[idx] = item;
    else all.unshift(item);

    localStorage.setItem(HISTORY_KEY, JSON.stringify(all.slice(0, 60)));
  }

  function clearActiveChatView() {
    stopSpeechCompletely(true);
    history = [];
    currentChatId = null;
    pendingImageDataUrl = null;
    updateAttachPreview(null);
    localStorage.removeItem(SESSION_KEY);
    const messagesEl = $("messages");
    const welcomeEl = $("welcome");
    if (messagesEl) messagesEl.innerHTML = "";
    if (welcomeEl) welcomeEl.classList.remove("hidden");
  }

  function saveSession(lastActive = Date.now()) {
    if (!history.length && !currentChatId) {
      localStorage.removeItem(SESSION_KEY);
      return;
    }
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ history, chatId: currentChatId, lastActive })
    );
  }

  function scheduleOneMinuteClear() {
    clearTimeout(inactivityTimer);
    if (!history.length) return;
    inactivityTimer = setTimeout(() => {
      const s = safeParse(localStorage.getItem(SESSION_KEY), null);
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

  function appendMessageBubble(role, text, imageUrl = null) {
    const messagesEl = $("messages");
    const welcomeEl = $("welcome");
    if (!messagesEl) return;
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
      img.style.borderRadius = "12px";
      img.style.display = "block";
      img.style.marginBottom = text ? "8px" : "0";
      bubble.appendChild(img);
    }

    if (text) {
      const div = document.createElement("div");
      div.textContent = text;
      bubble.appendChild(div);
    }

    row.appendChild(bubble);
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function renderMessages() {
    const messagesEl = $("messages");
    const welcomeEl = $("welcome");
    if (!messagesEl) return;
    messagesEl.innerHTML = "";
    if (!history.length) {
      if (welcomeEl) welcomeEl.classList.remove("hidden");
      return;
    }
    if (welcomeEl) welcomeEl.classList.add("hidden");

    for (const msg of history) {
      if (typeof msg.content === "string") {
        appendMessageBubble(msg.role, msg.content, msg.imageUrl || null);
      } else if (Array.isArray(msg.content)) {
        const txt = msg.content
          .filter((p) => p.type === "text")
          .map((p) => p.text)
          .join(" ");
        const imgPart = msg.content.find((p) => p.type === "image_url" && p.image_url?.url);
        appendMessageBubble(msg.role, txt, imgPart?.image_url?.url || msg.imageUrl || null);
      }
    }
  }

  function checkOneMinuteReturn() {
    const s = safeParse(localStorage.getItem(SESSION_KEY), null);
    if (!s || !Array.isArray(s.history) || !s.history.length) return;

    const elapsed = Date.now() - (s.lastActive || 0);
    if (elapsed <= ONE_MIN) {
      history = s.history;
      currentChatId = s.chatId || null;
      renderMessages();
      scheduleOneMinuteClear();
    } else {
      history = s.history;
      currentChatId = s.chatId || null;
      archiveCurrentChatToHistory();
      clearActiveChatView();
    }
  }

  async function handleSend() {
    if (isSending) return;
    const inputEl = getPromptInput();
    const rawText = inputEl ? String(inputEl.value || "").trim() : "";
    const imgToSend = pendingImageDataUrl;
    if (!rawText && !imgToSend) return;

    isSending = true;
    if (inputEl) inputEl.value = "";
    pendingImageDataUrl = null;
    updateAttachPreview(null);
    const fileEl = getPhotoInput();
    if (fileEl) fileEl.value = "";
    const attachMenu = $("attachMenu");
    if (attachMenu) attachMenu.classList.add("hidden");

    const userContent = imgToSend
      ? [
          { type: "text", text: rawText || "Is photo ko edit karo" },
          { type: "image_url", image_url: { url: imgToSend } }
        ]
      : rawText;

    history.push({ role: "user", content: userContent });
    appendMessageBubble("user", rawText || "Photo attached", imgToSend);
    touchSession();

    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const errMsg = data.error || "Request failed";
        history.push({ role: "assistant", content: errMsg });
        appendMessageBubble("assistant", errMsg);
      } else {
        const replyText = data.reply || "Done bhai!";
        history.push({
          role: "assistant",
          content: replyText,
          imageUrl: data.imageUrl || null
        });
        appendMessageBubble("assistant", replyText, data.imageUrl || null);
      }
      touchSession();
    } catch (_err) {
      const netMsg = "Network error, ek baar phir try karo.";
      history.push({ role: "assistant", content: netMsg });
      appendMessageBubble("assistant", netMsg);
      touchSession();
    } finally {
      isSending = false;
    }
  }

  function openGalleryPicker() {
    const fileEl = getPhotoInput();
    if (fileEl) fileEl.click();
  }

  function startMicInput() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;
    try {
      const rec = new SpeechRec();
      rec.lang = "hi-IN";
      rec.interimResults = false;
      rec.onresult = (event) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || "";
        const inputEl = getPromptInput();
        if (transcript && inputEl) {
          inputEl.value = inputEl.value
            ? `${inputEl.value.trim()} ${transcript}`
            : transcript;
          inputEl.focus();
        }
      };
      rec.start();
    } catch (_e) {}
  }

  document.addEventListener("click", (e) => {
    const target = e.target;
    if (!target) return;

    if (target.closest("#sendBtn, [data-action='send']")) {
      e.preventDefault();
      handleSend();
      return;
    }

    if (target.closest("#openAttachBtn, #attachBtn, #plusBtn, [aria-label='Attach']")) {
      e.preventDefault();
      const menu = $("attachMenu");
      if (menu) menu.classList.toggle("hidden");
      else openGalleryPicker();
      return;
    }

    if (target.closest("#pickGalleryBtn")) {
      e.preventDefault();
      openGalleryPicker();
      return;
    }

    if (target.closest("#closeAttachMenu")) {
      e.preventDefault();
      const menu = $("attachMenu");
      if (menu) menu.classList.add("hidden");
      return;
    }

    if (target.closest("#micBtn")) {
      e.preventDefault();
      startMicInput();
      return;
    }

    if (target.closest("#listenBtn, #voiceBtn")) {
      e.preventDefault();
      if (isSpeaking) pauseSpeechAtChunk();
      else if (isSpeechPaused) resumeSpeechFromChunk();
      else startSpeech(getLastAssistantText());
      return;
    }

    if (target.closest("#stopSoundBtn, #stopVoiceBtn")) {
      e.preventDefault();
      pauseSpeechAtChunk();
      return;
    }

    if (target.closest("#resumeSoundBtn, #resumeVoiceBtn")) {
      e.preventDefault();
      resumeSpeechFromChunk();
    }
  });

  document.addEventListener("change", (e) => {
    const fileEl = getPhotoInput();
    if (e.target === fileEl && fileEl && fileEl.files && fileEl.files[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        pendingImageDataUrl = typeof reader.result === "string" ? reader.result : null;
        updateAttachPreview(pendingImageDataUrl);
        const menu = $("attachMenu");
        if (menu) menu.classList.add("hidden");
      };
      reader.readAsDataURL(fileEl.files[0]);
    }
  });

  document.addEventListener("keydown", (e) => {
    const inputEl = getPromptInput();
    if (e.target === inputEl && e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    } else if (e.target === inputEl && history.length) {
      touchSession();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveSession(Date.now());
    else checkOneMinuteReturn();
  });

  window.addEventListener("DOMContentLoaded", () => {
    checkOneMinuteReturn();
  });
})();
