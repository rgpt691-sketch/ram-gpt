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

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mime: m[1], base64: m[2], buffer: Buffer.from(m[2], "base64") };
}

async function generateWithHF(prompt) {
  const token = process.env.HF_TOKEN;
  if (!token) throw new Error("HF_TOKEN set nahi hai.");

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
    }
    const errData = await resp.json().catch(() => ({}));
    lastError = errData.error || `HF Error (${resp.status})`;
  }
  throw new Error(lastError);
}

async function editOrGenerateWithHF(prompt, imageDataUrl) {
  const token = process.env.HF_TOKEN;
  if (!token) throw new Error("HF_TOKEN set nahi hai.");

  const parsed = parseDataUrl(imageDataUrl);
  if (parsed) {
    const editModels = [
      process.env.HF_EDIT_MODEL || "timbrooks/instruct-pix2pix",
      "stabilityai/stable-diffusion-xl-base-1.0"
    ];
    for (const model of editModels) {
      try {
        const resp = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            inputs: parsed.base64,
            parameters: { prompt, strength: 0.7 }
          })
        });
        if (resp.ok) {
          const arrayBuf = await resp.arrayBuffer();
          const base64 = Buffer.from(arrayBuf).toString("base64");
          const contentType = resp.headers.get("content-type") || "image/png";
          return `data:${contentType};base64,${base64}`;
        }
      } catch (_err) {
        // Fallback to image generation below
      }
    }
  }

  const finalPrompt = parsed
    ? `${prompt}. Edited and redesigned high-detail image based on uploaded photo, vibrant lighting, sharp focus`
    : prompt;
  return generateWithHF(finalPrompt);
}

app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body || {};
    if (!Array.isArray(messages) || !messages.length) {
      return res.status(400).json({ error: "messages array is required" });
    }
    if (!process.env.AI_API_KEY) {
      return res.status(503).json({ error: "AI_API_KEY missing hai." });
    }

    const lastUserMsg = [...messages].reverse().find(m => m.role === "user");
    const lastText = typeof lastUserMsg?.content === "string"
      ? lastUserMsg.content
      : Array.isArray(lastUserMsg?.content)
        ? lastUserMsg.content.filter(p => p.type === "text").map(p => p.text).join(" ")
        : "";

    const attachedImgPart = Array.isArray(lastUserMsg?.content)
      ? lastUserMsg.content.find(p => p.type === "image_url" && p.image_url?.url)
      : null;

    const wantsPhotoEditOrGen =
      Boolean(attachedImgPart && /(edit|एडिट|design|डिज़ाइन|behtar|बेहतर|badal|बदल|bana|बना|style|स्टाइल|rang|रंग|filter|फ़िल्टर|change|modify|fix)/i.test(lastText || "edit photo")) ||
      /(generate image|create image|image bana|इमेज बना|फ़ोटो बना|photo bana|tasveer bana|wallpaper bana|logo bana|photo edit|edit photo|फ़ोटो एडिट|draw a|make an image)/i.test(lastText);

    if (wantsPhotoEditOrGen) {
      if (!process.env.HF_TOKEN) {
        return res.status(400).json({ error: "HF_TOKEN set nahi hai, isliye image edit/generate nahi ho pa raha." });
      }
      try {
        const imageDataUrl = await editOrGenerateWithHF(
          lastText || "Enhance and redesign this photo with vibrant lighting and crisp detail",
          attachedImgPart?.image_url?.url || null
        );
        return res.json({
          reply: attachedImgPart
            ? "लो भाई! तुम्हारी फ़ोटो के हिसाब से एडिट और डिज़ाइन करके नई इमेज बना दी है 🔥🎨"
            : "लो भाई! तुम्हारे प्रॉम्प्ट के हिसाब से इमेज तैयार कर दी है 🔥🎨",
          imageUrl: imageDataUrl
        });
      } catch (hfErr) {
        return res.status(502).json({ error: `Hugging Face error: ${hfErr.message}` });
      }
    }

    const base = (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
    const system = {
      role: "system",
      content: "You are RAM GPT, created by RAM Bhai. Talk like a smart, warm, fun, and helpful best friend (yaar/bhai style) — never robotic or boring! Match the user's language naturally (Hindi, Hinglish, Bengali, English, Assamese). Never claim you cannot edit or generate images when HF image tools are configured; keep responses friendly, clear, and well-formatted."
    };

    const clean = messages.slice(-20).map(m => {
      const role = m.role === "assistant" ? "assistant" : "user";
      if (typeof m.content === "string") {
        return { role, content: m.content.slice(0, 30000) };
      }
      if (Array.isArray(m.content)) {
        const textParts = m.content.map(p => {
          if (p.type === "text") return String(p.text || "");
          if (p.type === "image_url") return "[User ne ek photo attach ki hai]";
          return "";
        }).filter(Boolean).join("\n");
        return { role, content: textParts.slice(0, 30000) || "Attachment sent" };
      }
      return { role, content: String(m.content || "").slice(0, 30000) };
    });

    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.AI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.AI_MODEL || "openai/gpt-oss-20b",
        messages: [system, ...clean],
        temperature: 0.75
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || "AI provider request failed" });
    }

    res.json({ reply: data.choices?.[0]?.message?.content || "अरे यार, जवाब बन नहीं पाया। एक बार फिर ट्राई करो!" });
  } catch (err) {
    console.error("chat error:", err);
    res.status(500).json({ error: "Server error. थोड़ी देर में फिर ट्राई करो।" });
  }
});

app.post("/api/image", async (req, res) => {
  try {
    const { prompt, imageBase64 } = req.body || {};
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ error: "Prompt likhna zaroori hai bhai!" });
    }
    const imageDataUrl = await editOrGenerateWithHF(prompt, imageBase64 || null);
    res.json({ imageUrl: imageDataUrl });
  } catch (err) {
    console.error("image error:", err);
    res.status(500).json({ error: err.message || "Image generation/editing failed." });
  }
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`RAM GPT listening on ${PORT}`));
