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
app.use(express.json({ limit: "35mb" }));
app.use("/api/", rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    name: "RAM GPT",
    status: "online",
    configured: Boolean(process.env.AI_API_KEY),
    hfConfigured: Boolean(process.env.HF_TOKEN),
    model: process.env.AI_MODEL || "openai/gpt-oss-20b"
  });
});

async function generateWithHF(prompt) {
  const token = process.env.HF_TOKEN;
  if (!token) throw new Error("HF_TOKEN Render environment mein set nahi hai.");

  const models = [
    process.env.HF_IMAGE_MODEL || "black-forest-labs/FLUX.1-schnell",
    "stabilityai/stable-diffusion-xl-base-1.0"
  ];

  let lastError = "Hugging Face image generation failed";
  for (const model of models) {
    const resp = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ inputs: prompt })
    });

    if (resp.ok) {
      const arrayBuf = await resp.arrayBuffer();
      const base64 = Buffer.from(arrayBuf).toString("base64");
      const contentType = resp.headers.get("content-type") || "image/png";
      return `data:${contentType};base64,${base64}`;
    } else {
      const errData = await resp.json().catch(() => ({}));
      lastError = errData.error || `HF Error (${resp.status})`;
    }
  }
  throw new Error(lastError);
}

app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body || {};
    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({ error: "messages array is required" });
    }
    if (!process.env.AI_API_KEY) {
      return res.status(503).json({ error: "AI_API_KEY missing hai. Render environment mein add karo." });
    }

    const lastUserMsg = [...messages].reverse().find(m => m.role === "user");
    const lastText = typeof lastUserMsg?.content === "string"
      ? lastUserMsg.content
      : Array.isArray(lastUserMsg?.content)
        ? lastUserMsg.content.filter(p => p.type === "text").map(p => p.text).join(" ")
        : "";

    const hasImageInTurn = Array.isArray(lastUserMsg?.content) &&
      lastUserMsg.content.some(p => p.type === "image_url" && p.image_url?.url);

    // Generate / edit image via HF when user explicitly asks for image generation/editing
    const wantsImageGen = /(generate image|create image|image bana|tasveer bana|wallpaper bana|logo bana|draw a|make an image)/i.test(lastText);
    if (wantsImageGen && process.env.HF_TOKEN) {
      try {
        const imageDataUrl = await generateWithHF(lastText);
        return res.json({
          reply: `Lo bhai! Tumhare kehne ke hisab se image taiyar kar di hai 🔥🎨`,
          imageUrl: imageDataUrl
        });
      } catch (hfErr) {
        console.error("HF image error:", hfErr.message);
      }
    }

    const base = (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
    const system = {
      role: "system",
      content: `You are RAM GPT, created by RAM Bhai. Talk like a smart, warm, fun, and helpful best friend (yaar/bhai style) — never robotic or boring! Match the user's language naturally (Hindi, Hinglish, Bengali, English, Assamese). When a user shares a photo or screenshot, examine it carefully and give helpful, clear answers about what is in the image. Never say "I cannot view images" when an image is provided.`
    };

    const clean = messages.slice(-20).map(m => {
      const role = m.role === "assistant" ? "assistant" : "user";
      if (typeof m.content === "string") {
        return { role, content: m.content.slice(0, 30000) };
      }
      if (Array.isArray(m.content)) {
        const formattedParts = m.content.map(p => {
          if (p.type === "image_url" && p.image_url?.url) {
            return {
              type: "image_url",
              image_url: { url: String(p.image_url.url).slice(0, 12000000) }
            };
          }
          return {
            type: "text",
            text: String(p.text || "Please inspect this attached image.").slice(0, 30000)
          };
        });
        return { role, content: formattedParts };
      }
      return { role, content: String(m.content || "").slice(0, 30000) };
    });

    // Use vision-capable model automatically when an image is attached
    const modelToUse = hasImageInTurn
      ? (process.env.VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct")
      : (process.env.AI_MODEL || "openai/gpt-oss-20b");

    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.AI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: modelToUse,
        messages: [system, ...clean],
        temperature: 0.75
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || "AI provider request failed" });
    }

    res.json({ reply: data.choices?.[0]?.message?.content || "Arre yaar, jawab ban nahi paya. Ek baar phir try karo!" });
  } catch (err) {
    console.error("chat error:", err);
    res.status(500).json({ error: "Server error. Thodi der mein phir try karo." });
  }
});

app.post("/api/image", async (req, res) => {
  try {
    const { prompt } = req.body || {};
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "Prompt likhna zaroori hai bhai!" });
    }
    const imageDataUrl = await generateWithHF(prompt);
    res.json({ imageUrl: imageDataUrl });
  } catch (err) {
    console.error("image error:", err);
    res.status(500).json({ error: err.message || "Image generation failed." });
  }
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`RAM GPT listening on ${PORT}`));
