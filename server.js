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
app.use(
  "/api/",
  rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false
  })
);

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
  return { mime: m[1], base64: m[2] };
}

async function resolveSupportedImageModels() {
  const envModels = [process.env.HF_IMAGE_MODEL, process.env.HF_EDIT_MODEL].filter(Boolean);
  const fallbackList = [
    ...envModels,
    "black-forest-labs/FLUX.1-schnell",
    "stabilityai/stable-diffusion-3.5-large",
    "black-forest-labs/FLUX.1-dev"
  ];
  return [...new Set(fallbackList)];
}

async function callHFModel(model, prompt) {
  const token = process.env.HF_TOKEN;
  const errors = [];

  // Try /v1/images/generations on router
  try {
    const v1Resp = await fetch("https://router.huggingface.co/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        prompt,
        n: 1,
        size: "1024x1024"
      })
    });

    if (v1Resp.ok) {
      const v1Data = await v1Resp.json().catch(() => ({}));
      const item = v1Data?.data?.[0];
      if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
      if (item?.url) return item.url;
    } else {
      const err1 = await v1Resp.json().catch(() => ({}));
      errors.push(`v1(${v1Resp.status}): ${err1.error || err1.message || "failed"}`);
    }
  } catch (e) {
    errors.push(`v1: ${e.message}`);
  }

  // Try /hf-inference/models/<model> on router
  try {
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
    const msg =
      typeof errData.error === "string"
        ? errData.error
        : errData.message || `HF Error (${resp.status})`;
    errors.push(`hf-inference(${resp.status}): ${msg}`);
  } catch (e) {
    errors.push(`hf-inference: ${e.message}`);
  }

  throw new Error(`${model} -> ${errors.join(" | ")}`);
}

async function editOrGenerateWithHF(prompt, imageDataUrl) {
  const token = process.env.HF_TOKEN;
  if (!token) throw new Error("HF_TOKEN set nahi hai.");

  const parsed = parseDataUrl(imageDataUrl);
  const cleanPrompt = String(prompt || "").trim();

  const finalPrompt = parsed
    ? `${cleanPrompt || "Redesign and enhance this photo"}. Creative redesigned artwork inspired by uploaded image (${parsed.mime}), glowing neon effects, crisp lighting, sharp focus`
    : cleanPrompt;

  const models = await resolveSupportedImageModels();
  let lastError = "Hugging Face image generation/editing failed";

  for (const model of models) {
    try {
      return await callHFModel(model, finalPrompt);
    } catch (err) {
      lastError = err.message;
    }
  }
  throw new Error(lastError);
}

function isImageRequest(text, hasImage) {
  const cleanText = String(text || "").trim();
  const genPattern =
    /(generate image|create image|image bana|इमेज बना|फ़ोटो बना|फोटो बना|photo bana|tasveer bana|wallpaper bana|logo bana|draw a|make an image)/i;
  const editPattern =
    /(edit|एडिट|design|डिज़ाइन|डिजाइन|behtar|बेहतर|badal|बदल|bana|बना|style|स्टाइल|rang|रंग|filter|फ़िल्टर|change|modify|fix|sudhar|सुधार|karo)/i;

  if (genPattern.test(cleanText)) return true;
  if (hasImage) {
    if (!cleanText || /^Is photo\/screen ko dhyan se dekho/i.test(cleanText)) return true;
    if (editPattern.test(cleanText)) return true;
  }
  return false;
}

async function askChatModel(messages) {
  const base = (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
  const system = {
    role: "system",
    content:
      "You are RAM GPT, created by RAM Bhai. Talk like a smart, warm, fun, and helpful best friend (yaar/bhai style) — never robotic or boring! Match the user's language naturally (Hindi, Hinglish, Bengali, English, Assamese). Keep responses clear, accurate, and friendly."
  };

  const clean = messages.slice(-15).map((m) => {
    const role = m.role === "assistant" ? "assistant" : "user";
    if (typeof m.content === "string") {
      return { role, content: m.content.slice(0, 20000) };
    }
    if (Array.isArray(m.content)) {
      const textParts = m.content
        .map((p) =>
          p.type === "text"
            ? String(p.text || "")
            : p.type === "image_url"
              ? "[Photo attached]"
              : ""
        )
        .filter(Boolean)
        .join("\n");
      return { role, content: textParts.slice(0, 20000) || "Message sent" };
    }
    return { role, content: String(m.content || "").slice(0, 20000) };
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
    throw new Error(data.error?.message || "AI provider request failed");
  }

  return (
    data.choices?.[0]?.message?.content ||
    "अरे यार, जवाब बन नहीं पाया। एक बार फिर ट्राई करो!"
  );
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

    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
    const lastText =
      typeof lastUserMsg?.content === "string"
        ? lastUserMsg.content
        : Array.isArray(lastUserMsg?.content)
          ? lastUserMsg.content
              .filter((p) => p.type === "text")
              .map((p) => p.text)
              .join(" ")
          : "";

    const attachedImgPart = Array.isArray(lastUserMsg?.content)
      ? lastUserMsg.content.find((p) => p.type === "image_url" && p.image_url?.url)
      : null;

    if (isImageRequest(lastText, Boolean(attachedImgPart))) {
      if (process.env.HF_TOKEN) {
        try {
          const promptToUse =
            lastText && !/^Is photo\/screen ko dhyan se dekho/i.test(lastText)
              ? lastText
              : "Enhance and redesign this image with vibrant neon colors, crisp lighting, and high detail";

          const imageDataUrl = await editOrGenerateWithHF(
            promptToUse,
            attachedImgPart?.image_url?.url || null
          );

          return res.json({
            reply: attachedImgPart
              ? "Lo bhai! Tumhari photo ke hisab se edit/design karke nayi image bana di hai 🔥🎨"
              : "Lo bhai! Tumhare prompt ke hisab se image taiyar kar di hai 🔥🎨",
            imageUrl: imageDataUrl
          });
        } catch (hfErr) {
          console.error("HF image error:", hfErr.message);
          const fallbackReply = await askChatModel([
            ...messages,
            {
              role: "user",
              content: `User asked to generate/edit an image ("${lastText || "redesign photo"}"), and Hugging Face returned: ${hfErr.message}. Explain clearly in friendly Hinglish what to check on Hugging Face (token permission "Make calls to Inference Providers" or supported image model) and give a crisp image prompt they can use.`
            }
          ]);
          return res.json({ reply: fallbackReply });
        }
      }
    }

    const reply = await askChatModel(messages);
    res.json({ reply });
  } catch (err) {
    console.error("chat error:", err);
    res.status(500).json({ error: err.message || "Server error. थोड़ी देर में फिर ट्राई करो।" });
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
