// ======================================================
//        RAM GPT - FRONTEND (Render-Ready)
//   Server-connected: /api/chat, /api/history, /api/memory
// ======================================================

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

// ======================================================
//         STATUS CHECK (Kis provider se judi hai)
// ======================================================
(async () => {
  try {
    const res = await fetch("/api/status");
    const st = await res.json();
    if (!st.configured) {
      addMessage("⚠️ RAM GPT abhi connect nahi hai!\nRender Dashboard → Environment → GEMINI_API_KEY add karo.", "bot");
    }
  } catch { /* offline mode */ }
})();

// ======================================================
//         HISTORY LOAD (Server se purani chat)
// ======================================================
(async () => {
  try {
    const res = await fetch("/api/history");
    const history = await res.json();
    if (Array.isArray(history) && history.length) {
      const wel = document.querySelector(".welcome");
      if (wel) wel.style.display = "none";
      history.forEach(m => addMessage(m.content, m.role === "user" ? "user" : "bot"));
      chatBox.scrollTop = chatBox.scrollHeight;
    }
  } catch { /* ignore */ }
})();

// ======================================================
//                  CHAT ENGINE
// ======================================================
function addMessage(text, role) {
  const div = document.createElement("div");
  div.className = role === "user" ? "msg user-msg" : "msg bot-msg";
  div.textContent = text;
  chatBox.appendChild(div);
  chatBox.scrollTop = chatBox.scrollHeight;
}

async function sendMessage() {
  const text = userInput.value.trim();
  if (!text) return;

  const wel = document.querySelector(".welcome");
  if (wel) wel.style.display = "none";

  addMessage(text, "user");
  userInput.value = "";
  userInput.style.height = "auto";
  switchTab("chat");
  typing.classList.remove("hidden");

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text })
    });
    const data = await res.json();
    typing.classList.add("hidden");

    if (data.answer) {
      addMessage(data.answer, "bot");
    } else {
      addMessage("⚠️ " + (data.error || "Kuch gadbad ho gayi."), "bot");
    }
  } catch (err) {
    typing.classList.add("hidden");
    addMessage("⚠️ Server se connect nahi ho paya.\nInternet check karo ya thodi der baad try karo 🙏", "bot");
  }
  chatBox.scrollTop = chatBox.scrollHeight;
}

sendBtn.addEventListener("click", sendMessage);
userInput.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});
userInput.addEventListener("input", () => {
  userInput.style.height = "auto";
  userInput.style.height = Math.min(userInput.scrollHeight, 110) + "px";
});

clearBtn.addEventListener("click", async () => {
  await fetch("/api/history", { method: "DELETE" });
  chatBox.innerHTML = `
    <div class="welcome">
      <h2>🙏 Namaste!</h2>
      <p>Main <b>RAM GPT</b> hun — coding, hacking knowledge,<br>editing, baat-cheet... kuch bhi pucho,<br>apni bhasha mein! 😊</p>
    </div>`;
});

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
