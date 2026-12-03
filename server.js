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
