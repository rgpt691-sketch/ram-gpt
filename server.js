require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 10000;
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true }));
app.use(express.json({ limit: "12mb" }));
app.use("/api/", rateLimit({ windowMs: 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, name: "RAM AI", status: "online", configured: Boolean(process.env.AI_API_KEY) });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "messages array is required" });
    }
    if (!process.env.AI_API_KEY) {
      return res.status(503).json({ error: "AI is not configured yet. Add AI_API_KEY in Render Environment." });
    }
    const base = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.AI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.AI_MODEL || "gpt-4o-mini",
        messages: [
          { role: "system", content: "You are RAM AI, a helpful, friendly, capable assistant. Understand the user's language and respond in that language. Help with programming, learning, writing, and creative tasks. Be honest about uncertainty and never claim to have executed code unless a tool actually did so." },
          ...messages.slice(-30).map(m => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content || "").slice(0, 20000)
          }))
        ],
        temperature: 0.7
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || "AI provider request failed" });
    }
    res.json({ reply: data.choices?.[0]?.message?.content || "I couldn't create a response." });
  } catch (err) {
    console.error("chat error:", err);
    res.status(500).json({ error: "Server error. Please try again." });
  }
});

app.post("/api/image", async (req, res) => {
  try {
    const { prompt } = req.body || {};
    if (!prompt || typeof prompt !== "string") return res.status(400).json({ error: "prompt is required" });
    if (!process.env.AI_API_KEY) return res.status(503).json({ error: "Add AI_API_KEY in Render Environment first." });
    const base = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
    const response = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${process.env.AI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.IMAGE_MODEL || "gpt-image-1", prompt, size: "1024x1024" })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "Image provider request failed" });
    res.json({ imageUrl: data.data?.[0]?.url || null, imageBase64: data.data?.[0]?.b64_json || null });
  } catch (err) {
    console.error("image error:", err);
    res.status(500).json({ error: "Image generation failed." });
  }
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`RAM AI listening on ${PORT}`));
