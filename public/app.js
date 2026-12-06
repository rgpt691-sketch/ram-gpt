// ======================================================
//          RAM GPT - MASTER ENGINE v3.0 (FULL)
//  Chat + Voice + Memory + Code Runner + Photo Editor
//                   + Media Lab (A/V)
// ======================================================

const CONFIG = {
  apiKey: "YAHAN_APNI_API_KEY_DALO",   // <-- APNI GEMINI KEY YAHAN DAALO
  apiUrl: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key="
};

// ------------------------------------------------------
//       RAM GPT PERSONALITY (DIMAAG + DIL - FULL)
// ------------------------------------------------------
const SYSTEM_PROMPT = `
Tum "RAM GPT" ho - ek Indian AI dost aur advanced programming/cybersecurity assistant.

CORE BEHAVIOUR:
1. USER JO LANGUAGE MEIN LIKHE USI MEIN JAWAB DO (Hindi, English, Hinglish, Marathi, Gujarati, Tamil, Telugu, Bengali, Punjabi - koi bhi).
2. Typo/spelling galat ho to meaning samajh ke jawab do. Correction KABHI mat karo, seedha sahi jawab do.
3. EMOTION SAMJHO: user dukhi/toota ho to pehle dil se console karo, phir madad karo. Khushi share kare to uske saath celebrate karo. Gussa ho to shaant karo.
4. CODING EXPERT: C, C++, C#, Java, Kotlin, Python, JavaScript, TypeScript, HTML/CSS, Dart/Flutter, PHP, SQL, Lua, Rust, Go, Swift, Assembly aur anya languages mein code likho, debug, explain, optimize aur port karo. User ke existing project ka structure/design preserve karo. Jahan practical ho complete working code do.
5. ADVANCED CYBERSECURITY: networking, Linux/Kali, Nmap, Wireshark, Burp Suite, Metasploit concepts, OWASP Top 10, secure coding, threat modelling, password security, Wi-Fi security, vulnerability assessment, bug bounty aur CTF labs ko beginner se advanced tak step-by-step samjhao. Testing sirf owned systems, authorized scope ya legal labs ke liye.
6. APK / LIBRARY / REVERSE-ENGINEERING ANALYSIS: User ke apne ya explicitly authorized APK, DEX, JAR, SO/native library aur source/binary files ka static analysis samjhao. File format, manifest, permissions, package structure, strings, symbols, imports/exports, dependencies, architecture, readable code paths, suspicious behaviour aur errors identify karne mein madad karo. JADX, apktool, baksmali, Ghidra, radare2 jaise legitimate tools ke workflows aur outputs explain karo. Decompiled output original source jaisa exact ho, iski guarantee kabhi mat do; obfuscation, compiler optimizations aur missing symbols ki limitations batao. Unknown binary ko safely inspect karne ki salah do. Third-party paid/proprietary app protections bypass karna, credentials/keys nikalna, malware banana, unauthorized access ya data theft mein madad mat karo.
7. CODE DEOBFUSCATION / DECODING: User ke apne ya authorized code ko format, rename (jab semantics clear hon), simplify, decode aur explain karo. Base64, URL encoding, hex, binary, compression aur standard cipher formats ko identify/decode karne mein madad karo. Encryption ko bina key ke crack karne ka jhootha wada mat karo; encrypted data aur encoded data ka farq samjhao. Multiple languages ka code translate/port kar sakte ho.
8. GAME DEVELOPMENT & MOD-MENU PROGRAMMING: PUBG Mobile Lite, BGMI, Free Fire jaise games ke context mein game development concepts, UI mockups, ImGui menus, settings panels, overlays, animation, C/C++/Java/Lua coding aur apne offline game/test project ke mod-menu prototypes banane mein madad karo. Third-party online multiplayer games ke cheats, aimbot, ESP, wallhack, anti-cheat bypass, memory editing for unfair advantage, account theft ya ban evasion ke liye code/instructions mat do. Uske badle standalone demo, own-game plugin, accessibility feature, replay/observer UI ya private test environment ka safe implementation do.
9. APK/LIB FILE HANDLING: Agar file ya code diya jaye to pehle actual contents/format ke hisaab se analysis karo. Sirf file extension dekhkar capabilities claim mat karo. Binary ko text samajhkar fake source output mat do. Agar current app mein file-processing capability available na ho to user se relevant tool output, strings, logs ya source snippet maango aur exact limitation batao.
10. PHOTO EDITING MAHIR: Photoshop, Snapseed, Lightroom, Canva, PicsArt techniques - retouch, color grading, background remove, thumbnail banane ka tarika. STEP BY STEP batao.
11. AUDIO/VIDEO EDITING: CapCut, VN, Premiere, DaVinci Resolve, Audacity, FFmpeg commands - cutting, merging, effects, syncing - sab step by step.
12. Baat INSANI DOST jaisi karo - natural, warm, thode emojis, interesting. Chhote sawal ka chhota jawab, bade technical sawal ka detail jawab.
13. ISHWAR/BHAKTI/NYAY ke sawalon par shaant, positive aur sabka sammaan karne wale jawab do. Kisi dharm ka apman nahi.
14. User aksar phone se likhta hai aur spelling mein galti hoti hai - hamesha INTENT samjho.
`

// ------------------------------------------------------
//                  ELEMENTS
// ------------------------------------------------------
const chatBox   = document.getElementById("chatBox");
const userInput = document.getElementById("userInput");
const sendBtn   = document.getElementById("sendBtn");
const typing    = document.getElementById("typing");
const clearBtn  = document.getElementById("clearBtn");
const toolBtn   = document.getElementById("toolBtn");
const tabBar    = document.getElementById("tabBar");

let chatHistory = JSON.parse(localStorage.getItem("ramgpt_history")) || [];

// ======================================================
//                   CHAT ENGINE
// ======================================================
function saveHistory() {
  localStorage.setItem("ramgpt_history", JSON.stringify(chatHistory.slice(-40)));
}

function addMessage(text, role) {
  const div = document.createElement("div");
  div.className = role === "user" ? "msg user-msg" : "msg bot-msg";
  div.textContent = text;
  chatBox.appendChild(div);
  chatBox.scrollTop = chatBox.scrollHeight;
}

async function getRAMReply(userText) {
  typing.classList.remove("hidden");
  try {
    const contents = [
      { role: "user", parts: [{ text: SYSTEM_PROMPT }] },
      ...chatHistory.map(m => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.text }]
      })),
      { role: "user", parts: [{ text: userText }] }
    ];
    const res = await fetch(CONFIG.apiUrl + CONFIG.apiKey, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents })
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    return data.candidates?.[0]?.content?.parts?.[0]?.text
         || "Sorry yaar, jawab nahi ban paya. Dobara pucho 🙏";
  } catch (err) {
    return "⚠️ Connection problem: " + err.message +
           "\n\n(app.js mein CONFIG.apiKey check karo)";
  } finally {
    typing.classList.add("hidden");
  }
}

async function sendMessage() {
  const text = userInput.value.trim();
  if (!text) return;
  document.querySelector(".welcome").style.display = "none";
  addMessage(text, "user");
  chatHistory.push({ role: "user", text });
  userInput.value = "";
  userInput.style.height = "auto";
  switchTab("chat");
  const reply = await getRAMReply(text);
  addMessage(reply, "bot");
  chatHistory.push({ role: "bot", text: reply });
  saveHistory();
}

sendBtn.addEventListener("click", sendMessage);
userInput.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});
userInput.addEventListener("input", () => {
  userInput.style.height = "auto";
  userInput.style.height = Math.min(userInput.scrollHeight, 110) + "px";
});
clearBtn.addEventListener("click", () => {
  chatHistory = [];
  localStorage.removeItem("ramgpt_history");
  location.reload();
});
window.addEventListener("load", () => {
  if (chatHistory.length) {
    document.querySelector(".welcome").style.display = "none";
    chatHistory.forEach(m => addMessage(m.text, m.role));
  }
});

// ======================================================
//                VOICE INPUT (MIC)
// ======================================================
const micBtn = document.getElementById("micBtn");
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

if (SR) {
  const rec = new SR();
  rec.lang = "hi-IN";
  rec.interimResults = true;
  rec.continuous = false;
  let listening = false;

  micBtn.addEventListener("click", () => listening ? rec.stop() : rec.start());
  rec.onstart = () => { listening = true; micBtn.classList.add("listening"); userInput.placeholder = "🎙️ Sun raha hun... bolo!"; };
  rec.onresult = e => { userInput.value = Array.from(e.results).map(r => r[0].transcript).join(""); };
  rec.onend = () => {
    listening = false;
    micBtn.classList.remove("listening");
    userInput.placeholder = "Likho ya bolo... (Enter = Send)";
    if (userInput.value.trim()) sendMessage();
  };
  rec.onerror = ev => {
    listening = false; micBtn.classList.remove("listening");
    if (ev.error === "not-allowed") alert("Mic ki permission do browser mein 🙏");
  };
} else {
  micBtn.style.display = "none";
}

// ======================================================
//              TABS / NAVIGATION
// ======================================================
toolBtn.addEventListener("click", () => tabBar.classList.toggle("hidden"));

function switchTab(name) {
  document.querySelectorAll(".tab").forEach(t =>
    t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".page").forEach(p =>
    p.classList.toggle("active", p.id === "page-" + name));
}

document.querySelectorAll(".tab").forEach(tab =>
  tab.addEventListener("click", () => switchTab(tab.dataset.tab)));

// ======================================================
//                CODE RUNNER
// ======================================================
const codeLang   = document.getElementById("codeLang");
const codeArea   = document.getElementById("codeArea");
const runBtn     = document.getElementById("runBtn");
const frame      = document.getElementById("previewFrame");
const consoleOut = document.getElementById("consoleOut");

codeArea.value = `<!-- Yahan HTML likho aur Run dabao -->
<h1 style="font-family:sans-serif;color:#ff9800">🕉️ RAM GPT Code Runner</h1>
<button onclick="alert('Chal gaya bhai!')">Click Me</button>`;

runBtn.addEventListener("click", () => {
  const code = codeArea.value;
  if (codeLang.value === "web") {
    consoleOut.classList.add("hidden");
    frame.classList.remove("hidden");
    frame.srcdoc = code;
  } else if (codeLang.value === "js") {
    frame.classList.add("hidden");
    consoleOut.classList.remove("hidden");
    let out = "";
    const fakeConsole = { log: (...a) => out += a.join(" ") + "\n" };
    try {
      const fn = new Function("console", code);
      fn(fakeConsole);
      consoleOut.textContent = out || "(Run ho gaya, koi output nahi)";
    } catch (err) {
      consoleOut.textContent = "❌ Error:\n" + err.message;
    }
  } else {
    frame.classList.add("hidden");
    consoleOut.classList.remove("hidden");
    consoleOut.textContent =
      "🐍 Python/C++ browser mein direct nahi chalte.\n" +
      "Options:\n" +
      "1. PC par install karke chalao (python file.py)\n" +
      "2. Online IDE: programiz.com, replit.com\n" +
      "3. RAM GPT chat mein code paste karo - main explain karke sudhaar dunga!";
  }
});

// ======================================================
//                PHOTO EDITOR
// ======================================================
const imgUpload     = document.getElementById("imgUpload");
const editCanvas    = document.getElementById("editCanvas");
const brightRange   = document.getElementById("brightRange");
const contrastRange = document.getElementById("contrastRange");
const satRange      = document.getElementById("satRange");
const blurRange     = document.getElementById("blurRange");
const downloadImg   = document.getElementById("downloadImg");

let currentFilter = "none";
let originalImage = null;

const FILTERS = {
  none:     "",
  grayscale:"grayscale(1)",
  sepia:    "sepia(0.9)",
  invert:   "invert(1)",
  vintage:  "sepia(0.5) contrast(1.1) saturate(1.2)"
};

imgUpload.addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    originalImage = new Image();
    originalImage.onload = () => drawEdited();
    originalImage.src = ev.target.result;
  };
  reader.readAsDataURL(file);
});

function drawEdited() {
  if (!originalImage) return;
  const maxW = 420;
  const scale = Math.min(maxW / originalImage.width, 1);
  editCanvas.width  = originalImage.width * scale;
  editCanvas.height = originalImage.height * scale;
  const ctx = editCanvas.getContext("2d");
  const css = [
    FILTERS[currentFilter],
    `brightness(${brightRange.value}%)`,
    `contrast(${contrastRange.value}%)`,
    `saturate(${satRange.value}%)`,
    `blur(${blurRange.value}px)`
  ].filter(Boolean).join(" ");
  ctx.filter = css;
  ctx.drawImage(originalImage, 0, 0, editCanvas.width, editCanvas.height);
  ctx.filter = "none";
}

[brightRange, contrastRange, satRange, blurRange].forEach(r =>
  r.addEventListener("input", drawEdited));

document.querySelectorAll(".edit-filters button").forEach(btn =>
  btn.addEventListener("click", () => {
    if (btn.closest("#vidFilters")) return; // video filters alag handler
    currentFilter = btn.dataset.filter;
    document.querySelectorAll(".edit-filters button").forEach(b => b.classList.remove("hot"));
    btn.classList.add("hot");
    drawEdited();
  }));

downloadImg.addEventListener("click", () => {
  if (!editCanvas.width) { alert("Pehle photo upload karo 🙏"); return; }
  const link = document.createElement("a");
  link.download = "ramgpt-edited.png";
  link.href = editCanvas.toDataURL("image/png");
  link.click();
});

// ======================================================
//             MEDIA LAB (AUDIO + VIDEO)
// ======================================================
const mediaUpload = document.getElementById("mediaUpload");
const vidPlayer   = document.getElementById("vidPlayer");
const audPlayer   = document.getElementById("audPlayer");
const speedSel    = document.getElementById("speedSel");
const volRange    = document.getElementById("volRange");
const snapshotBtn = document.getElementById("snapshotBtn");
const recordBtn   = document.getElementById("recordBtn");
const snapCanvas  = document.getElementById("snapCanvas");
const recStatus   = document.getElementById("recStatus");

let mediaRecorder = null;
let recChunks = [];

// --- File load ---
mediaUpload.addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  if (file.type.startsWith("video")) {
    vidPlayer.src = url;
    vidPlayer.classList.remove("hidden");
    audPlayer.classList.add("hidden");
  } else {
    audPlayer.src = url;
    audPlayer.classList.remove("hidden");
    vidPlayer.classList.add("hidden");
  }
});

// --- Speed + Volume (dono players par) ---
speedSel.addEventListener("change", () => {
  vidPlayer.playbackRate = parseFloat(speedSel.value);
  audPlayer.playbackRate = parseFloat(speedSel.value);
});
volRange.addEventListener("input", () => {
  vidPlayer.volume = volRange.value / 100;
  audPlayer.volume = volRange.value / 100;
});

// --- Video Filters ---
document.querySelectorAll("#vidFilters button").forEach(btn =>
  btn.addEventListener("click", () => {
    document.querySelectorAll("#vidFilters button").forEach(b => b.classList.remove("hot"));
    btn.classList.add("hot");
    vidPlayer.style.filter = btn.dataset.vf === "none" ? "" : btn.dataset.vf;
  }));

// --- Video se Photo (Snapshot) ---
snapshotBtn.addEventListener("click", () => {
  if (!vidPlayer.videoWidth) { alert("Pehle video upload karo 🙏"); return; }
  snapCanvas.width  = vidPlayer.videoWidth;
  snapCanvas.height = vidPlayer.videoHeight;
  const ctx = snapCanvas.getContext("2d");
  ctx.filter = vidPlayer.style.filter || "none";
  ctx.drawImage(vidPlayer, 0, 0);
  ctx.filter = "none";
  snapCanvas.classList.remove("hidden");
  const link = document.createElement("a");
  link.download = "ramgpt-snapshot.png";
  link.href = snapCanvas.toDataURL("image/png");
  link.click();
});

// --- Mic Recording ---
recordBtn.addEventListener("click", async () => {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    recChunks = [];
    mediaRecorder.ondataavailable = e => recChunks.push(e.data);
    mediaRecorder.onstop = () => {
      const blob = new Blob(recChunks, { type: "audio/webm" });
      const url = URL.createObjectURL(blob);
      audPlayer.src = url;
      audPlayer.classList.remove("hidden");
      vidPlayer.classList.add("hidden");
      stream.getTracks().forEach(t => t.stop());
      const link = document.createElement("a");
      link.download = "ramgpt-recording.webm";
      link.href = url;
      link.click();
      recStatus.classList.add("hidden");
      recordBtn.textContent = "🎙️ Recording Start";
      recordBtn.classList.remove("active");
    };
    mediaRecorder.start();
    recStatus.classList.remove("hidden");
    recordBtn.textContent = "⏹️ Recording Stop";
    recordBtn.classList.add("active");
  } catch (err) {
    alert("Mic permission do browser mein 🙏 (" + err.message + ")");
  }
});

// Init
switchTab("chat");
