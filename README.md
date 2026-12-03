# RAM GPT

## Setup
1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env`.
3. Fill in your provider's actual `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` values privately on your server.
4. Run `npm install` then `npm start`.
5. Open `http://localhost:10000`.

Never upload or commit `.env`.

## Important provider compatibility notes
- Chat uses an OpenAI-compatible `/chat/completions` endpoint with Bearer authentication.
- Image generation requires your provider to support `/images/generations`; otherwise Image Studio will show the provider's error.
- Image attachments are sent as image_url data URLs and require a vision-capable model/provider.
- Text/Markdown/CSV/JSON files are included as text. PDF and video files are shown in the attachment tray but are not parsed or analyzed by this generic endpoint.
- Voice input and spoken replies use browser/device speech features and depend on browser support and permissions.
- Chat history is stored in this browser's localStorage. After five minutes of inactivity, the current chat is archived and a fresh session begins.
