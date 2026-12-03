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
