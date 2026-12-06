# RAM GPT

A starter project for building your own AI chat assistant. It includes a web chat UI, a private server-side API connection, saved chat history, a simple memory file, knowledge instructions, and file uploads.

## 1. Requirements
- Node.js 18 or newer
- An API key for an AI provider that supports the OpenAI Chat Completions API

## 2. Install
Open a terminal in this `RAM-GPT` folder and run:

```bash
npm install
```

## 3. Add your API key
Copy `.env.example` to `.env`, then open `.env` and replace `put_your_api_key_here` with your API key.

**Keep `.env private. Never send it to anyone or upload it to GitHub.**

## 4. Start RAM GPT

```bash
npm start
```

Open `http://localhost:3000` in your browser.

## Project structure

```text
RAM-GPT/
├── package.json
├── .env.example
├── .gitignore
├── server.js
├── README.md
├── knowledge/
│   └── core.md
├── data/
│   ├── memory.json       (created automatically)
│   ├── chats.json        (created automatically)
│   └── uploads/          (uploaded files)
└── public/
    ├── index.html
    ├── styles.css
    └── app.js
```

## What it does
- Sends chat requests through `server.js`; the API key is never placed in browser JavaScript.
- Saves recent chat history and a small editable memory note locally in `data/`.
- Reads `knowledge/core.md` as assistant instructions.
- Accepts TXT, MD, JSON, CSV, and PDF uploads. Text from supported files is added as context to the next chat request.
- Keeps uploaded files in `data/uploads/`.

## Important notes
- This is a starter application, not a trained AI model. The AI intelligence comes from the API provider configured in `.env`.
- Uploaded files and chat history are stored on the computer running the server. Do not upload sensitive documents unless you understand the provider's data policies.
- The included memory is a simple local note, not human-like unlimited memory.
- For public deployment, add authentication, rate limiting, HTTPS, file-size limits, and stronger access controls before exposing the app to the internet.
