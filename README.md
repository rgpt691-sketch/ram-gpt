# RAM GPT — Chat + RGB Voice UI

## Install
1. Use Node.js 20+.
2. Copy `.env.example` to `.env` and set your provider's real `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`. Keep secrets private.
3. Run `npm install` then `npm start`.
4. Open `http://localhost:10000`.

## Features
- ChatGPT-inspired mobile layout with RAM GPT branding and distinct RGB accents.
- Sidebar chat history and five-minute active-session timeout/archive in browser localStorage.
- Attachment menu for camera, photos, files and videos. Image attachments are sent to the configured vision-capable chat model; text files are included as text. Generic video/PDF/Office parsing is not implemented by this endpoint.
- Voice dictation uses browser SpeechRecognition. Live voice mode listens, sends recognized speech to `/api/chat`, reads the answer with browser SpeechSynthesis, then listens again. Use a supported browser (typically Chrome on Android), grant microphone permission, and use HTTPS. This is browser speech turn-taking, not a native real-time audio model connection; browser/device support and network latency affect operation.
- Image Studio uses `/api/image`; the configured provider must support `/images/generations`.

## Provider compatibility
Chat expects an OpenAI-compatible `/chat/completions` endpoint with Bearer authentication. Image generation expects `/images/generations`. A Hugging Face token alone does not guarantee these endpoints are available; configure the compatible inference endpoint and model supplied by your provider.

Never commit `.env` or share API keys.
