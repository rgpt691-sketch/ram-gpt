(() => {
  const ONE_MIN = 60 * 1000;
  const SESSION_KEY = "ram_gpt_session_v1";
  const HISTORY_KEY = "ram_gpt_history_v1";

  let history = [];
  let currentChatId = null;
  let inactivityTimer = null;
  let isSending = false;

  // Speech state with chunk tracking for Stop / Resume
  let speechChunks = [];
  let speechChunkIndex = 0;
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
  const micBtn = $("micBtn");
  const listenBtn = $("listenBtn") || $("voiceBtn");
  const soundPopup = $("soundPopup") || $("voicePopup");
  const stopSoundBtn = $("stopSoundBtn") || $("stopVoiceBtn");
  const resumeSoundBtn = $("resumeSoundBtn") || $("resumeVoiceBtn");

  let pendingImageDataUrl = null;

  function safeParse(raw, fallback) {
    try {
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) {
      return fallback;
    }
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
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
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
      if (speechChunkIndex < speechChunks.length) {
        speakFromCurrentChunk();
      } else {
        stopSpeechCompletely(true);
      }
    };

    utter.onerror = () => {
      if (isSpeechPaused) return;
      speechChunkIndex += 1;
      if (speechChunkIndex < speechChunks.length) {
        speakFromCurrentChunk();
      } else {
        stopSpeechCompletely(true);
      }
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
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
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
    if (speechChunkIndex >= speechChunks.length) {
      speechChunkIndex = 0;
    }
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
    if (!Array.isArray(history) || !history.length) return;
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
    localStorage.removeItem(SESSION_KEY);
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
      JSON.stringify({
        history,
        chatId: currentChatId,
        lastActive
      })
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
    if (!messagesEl) return;
    if (welcomeEl) welcomeEl.classList.add("hidden");

    const row = document.createElement("div");
    row.className = `msg ${role === "user" ? "user" : "assistant"}`;

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    if (imageUrl) {
      const img = document.createElement("img");
      img.src = imageUrl;
      img.alt = "Attached or generated image";
      img.style.maxWidth = "260px";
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
    const rawText = promptInput ? String(promptInput.value || "").trim() : "";
    const imgToSend = pendingImageDataUrl;
    if (!rawText && !imgToSend) return;

    isSending = true;
    if (promptInput) promptInput.value = "";
    pendingImageDataUrl = null;
    if (photoInput) photoInput.value = "";
    if (attachMenu) attachMenu.classList.add("hidden");

    const userContent = imgToSend
      ? [
          { type: "text", text: rawText || "Is photo ko edit karo" },
          { type: "image_url", image_url: { url: imgToSend } }
        ]
      : rawText || "Is photo ko edit karo";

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

  function startMicInput() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;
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
      rec.start();
    } catch (_e) {}
  }

  function bindEvents() {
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

    if (photoInput) {
      photoInput.addEventListener("change", () => {
        const file = photoInput.files && photoInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          pendingImageDataUrl = typeof reader.result === "string" ? reader.result : null;
          if (attachMenu) attachMenu.classList.add("hidden");
        };
        reader.readAsDataURL(file);
      });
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
        if (isSpeaking) {
          pauseSpeechAtChunk();
        } else if (isSpeechPaused) {
          resumeSpeechFromChunk();
        } else {
          startSpeech(getLastAssistantText());
        }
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
        saveSession(Date.now());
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
