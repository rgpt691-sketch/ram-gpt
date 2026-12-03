require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 10000;

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true }));
app.use(express.json({ limit: "12mb" }));
app.use("/api/", rateLimit({ windowMs: 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false }));

// ---------------------------------------------------------------
// Settings (Render Environment se aate hain)
//   AI_BASE_URL   = https://api.groq.com/openai/v1
//   AI_API_KEY    = Groq key
//   AI_MODEL      = openai/gpt-oss-20b          (text chat)
//   VISION_MODEL  = qwen/qwen3.8-27b            (photo samajhna) [optional]
//   HF_TOKEN      = Hugging Face token          (image banana / edit)
//   HF_PROVIDER   = auto                        [optional]
//   HF_IMAGE_MODEL / HF_EDIT_MODEL              [optional]
// ---------------------------------------------------------------
const BASE = () => (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
const TEXT_MODEL = () => process.env.AI_MODEL || "openai/gpt-oss-20b";
const VISION_MODEL = () => process.env.VISION_MODEL || "qwen/qwen3.8-27b";
const HF_PROVIDER = () => process.env.HF_PROVIDER || "auto";

const IMAGE_MODELS = () =>
  [process.env.HF_IMAGE_MODEL, "black-forest-labs/FLUX.1-schnell", "black-forest-labs/FLUX.1-dev", "stabilityai/stable-diffusion-xl-base-1.0"].filter(Boolean);
const EDIT_MODELS = () =>
