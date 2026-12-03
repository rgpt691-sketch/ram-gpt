require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 10000;

app.set("trust proxy", 1); // Render proxy ke peeche rate-limit sahi chalne ke liye
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true }));
app.use(express.json({ limit: "12mb" }));
app.use(
  "/api/",
  rateLimit({ windowMs: 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false })
);

const SYSTEM_PROMPT =
  "You are RAM AI, a helpful, friendly, capable assistant. Understand the user's language and respond in that language. Help with programming, learning, writing, and creative tasks. Be honest about uncertainty and never claim to have executed code unless a tool actually did so.";

const MAX_IMAGE_CHARS = 8 * 1024 * 1024; // ~8MB base64

function getBase() {
  return (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
}

async function callProvider(url, body, timeoutMs = 60000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.AI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

function contentToText(content) {
  if (Array.isArray(content)) {
    return content
      .filter((p) => p && p.type === "text")
      .map((p) => p.text)
      .join(" ");
  }
  return String(content || "");
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, name: "RAM AI", status: "online", configured: Boolean(process.env.AI_API_KEY) });
});

app.post("/api/chat", async (req, res) => {
  try {
    const { messages, image } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "messages array is required" });
    }
    if (!process.env.AI_API_KEY) {
      return res.status(503).json({ error: "AI is not configured yet. Add AI_API_KEY in Render Environment." });
    }

    // Purani history sirf text hoti hai
    const recent = messages.slice(-30).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: contentToText(m.content).slice(0, 20000)
    }));

    // Photo sirf latest user message ke saath jaati hai
    if (typeof image === "string" && image.length > 0) {
      if (!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(image)) {
        return res.status(400).json({ error: "Invalid image format." });
      }
      if (image.length > MAX_IMAGE_CHARS) {
        return res.status(413).json({ error: "Image bahut badi hai. Chhoti photo bhejo." });
      }
      const last = recent[recent.length - 1];
      if (last && last.role === "user") {
        last.content = [
          { type: "text", text: last.content || "Describe this image." },
          { type: "image_url", image_url: { url: image } }
        ];
      }
    }

    const response = await callProvider(`${getBase()}/chat/completions`, {
      model: process.env.AI_MODEL || "gpt-4o-mini",
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...recent],
      temperature: 0.7
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || "AI provider request failed" });
    }
    res.json({ reply: data.choices?.[0]?.message?.content || "I couldn't create a response." });
  } catch (err) {
    console.error("chat error:", err);
    if (err.name === "AbortError") {
      return res.status(504).json({ error: "AI ne jawab dene mein bahut time liya. Dobara try karo." });
    }
    res.status(500).json({ error: "Server error. Please try again." });
  }
});

app.post("/api/image", async (req, res) => {
  try {
    const { prompt } = req.body || {};
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "prompt is required" });
    }
    if (!process.env.AI_API_KEY) {
      return res.status(503).json({ error: "Add AI_API_KEY in Render Environment first." });
    }

    const response = await callProvider(
      `${getBase()}/images/generations`,
      {
        model: process.env.IMAGE_MODEL || "gpt-image-1",
        prompt: prompt.slice(0, 4000),
        size: "1024x1024"
      },
      120000
    );

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || "Image provider request failed" });
    }

    const item = data.data?.[0] || {};
    // gpt-image-1 base64 deta hai, dall-e URL deta hai. Dono handle.
    const imageUrl = item.url || (item.b64_json ? `data:image/png;base64,${item.b64_json}` : null);
    if (!imageUrl) return res.status(502).json({ error: "Image nahi bani. Dobara try karo." });
    res.json({ imageUrl });
  } catch (err) {
    console.error("image error:", err);
    if (err.name === "AbortError") {
      return res.status(504).json({ error: "Image banne mein bahut time laga. Dobara try karo." });
    }
    res.status(500).json({ error: "Image generation failed." });
  }
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`RAM AI listening on ${PORT}`));
