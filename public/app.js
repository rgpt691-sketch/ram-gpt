const ONE_MIN = 60 * 1000;
let inactivityTimer = null;

function safeCallStopSpeech() {
  try {
    if (typeof stopSpeechCompletely === "function") {
      stopSpeechCompletely(true);
    } else if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  } catch (_e) {}
}

function getStoreKey(name, fallback) {
  return typeof name === "string" && name ? name : fallback;
}

function archiveCurrentChatToHistory() {
  if (!Array.isArray(history) || !history.length) return;
  const hKey = getStoreKey(typeof HISTORY_KEY !== "undefined" ? HISTORY_KEY : "", "ram_gpt_history_v1");
  const all = safeParse(localStorage.getItem(hKey), []);
  const id = (typeof currentChatId !== "undefined" && currentChatId) || "chat-" + Date.now();
  if (typeof currentChatId !== "undefined") currentChatId = id;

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

  const existingIdx = all.findIndex((x) => x.id === id);
  if (existingIdx >= 0) all[existingIdx] = item;
  else all.unshift(item);

  localStorage.setItem(hKey, JSON.stringify(all.slice(0, 60)));
  if (typeof renderHistory === "function") renderHistory();
}

function clearActiveChatView() {
  safeCallStopSpeech();
  if (typeof history !== "undefined") history = [];
  if (typeof currentChatId !== "undefined") currentChatId = null;
  const sKey = getStoreKey(typeof SESSION_KEY !== "undefined" ? SESSION_KEY : "", "ram_gpt_session_v1");
  localStorage.removeItem(sKey);
  if (typeof messagesEl !== "undefined" && messagesEl) messagesEl.innerHTML = "";
  if (typeof welcome !== "undefined" && welcome) welcome.classList.remove("hidden");
}

function saveSession(lastActive = Date.now()) {
  const sKey = getStoreKey(typeof SESSION_KEY !== "undefined" ? SESSION_KEY : "", "ram_gpt_session_v1");
  const hasMsgs = Array.isArray(history) && history.length > 0;
  const hasId = typeof currentChatId !== "undefined" && Boolean(currentChatId);
  if (!hasMsgs && !hasId) {
    localStorage.removeItem(sKey);
    return;
  }
  localStorage.setItem(
    sKey,
    JSON.stringify({
      history: hasMsgs ? history : [],
      chatId: hasId ? currentChatId : null,
      lastActive
    })
  );
}

function scheduleOneMinuteClear() {
  clearTimeout(inactivityTimer);
  if (!Array.isArray(history) || !history.length) return;
  inactivityTimer = setTimeout(() => {
    const sKey = getStoreKey(typeof SESSION_KEY !== "undefined" ? SESSION_KEY : "", "ram_gpt_session_v1");
    const s = safeParse(localStorage.getItem(sKey), null);
    const lastActive = s?.lastActive || 0;
    if (Array.isArray(history) && history.length && Date.now() - lastActive >= ONE_MIN) {
      archiveCurrentChatToHistory();
      clearActiveChatView();
    }
  }, ONE_MIN);
}

function touchSession() {
  saveSession(Date.now());
  scheduleOneMinuteClear();
}

function checkOneMinuteReturn() {
  const sKey = getStoreKey(typeof SESSION_KEY !== "undefined" ? SESSION_KEY : "", "ram_gpt_session_v1");
  const s = safeParse(localStorage.getItem(sKey), null);
  if (!s) return;

  const elapsed = Date.now() - (s.lastActive || 0);
  if (Array.isArray(s.history) && s.history.length > 0) {
    if (elapsed <= ONE_MIN) {
      if (typeof history !== "undefined") history = s.history;
      if (typeof currentChatId !== "undefined") currentChatId = s.chatId || null;
      if (typeof renderMessages === "function") renderMessages();
      scheduleOneMinuteClear();
    } else {
      if (typeof history !== "undefined") history = s.history;
      if (typeof currentChatId !== "undefined") currentChatId = s.chatId || null;
      archiveCurrentChatToHistory();
      clearActiveChatView();
    }
  }
}
