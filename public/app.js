const ONE_MIN = 60 * 1000;
let inactivityTimer = null;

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

  const existingIdx = all.findIndex((x) => x.id === id);
  if (existingIdx >= 0) all[existingIdx] = item;
  else all.unshift(item);

  localStorage.setItem(HISTORY_KEY, JSON.stringify(all.slice(0, 60)));
  renderHistory();
}

function clearActiveChatView() {
  stopSpeechCompletely(true);
  history = [];
  currentChatId = null;
  localStorage.removeItem(SESSION_KEY);
  if (messagesEl) messagesEl.innerHTML = "";
  welcome?.classList.remove("hidden");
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

function checkOneMinuteReturn() {
  const s = safeParse(localStorage.getItem(SESSION_KEY), null);
  if (!s) return;

  const elapsed = Date.now() - (s.lastActive || 0);
  if (Array.isArray(s.history) && s.history.length > 0) {
    if (elapsed <= ONE_MIN) {
      // 1 minute ke andar wapas aaya: purani chat continue hogi
      history = s.history;
      currentChatId = s.chatId || null;
      renderMessages();
      scheduleOneMinuteClear();
    } else {
      // 1 minute se zyada ho gaya: history mein save karke active chat clear
      history = s.history;
      currentChatId = s.chatId || null;
      archiveCurrentChatToHistory();
      clearActiveChatView();
    }
  }
}
