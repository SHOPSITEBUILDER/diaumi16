# DIAUMI 16 — Social + AI (Phase 1)

A responsive, warm-neutral / olive / ivory social chat prototype. It is intentionally not purple. The supplied visual reference was a two-screen messaging UI; this version adapts that structure into a desktop-first, mobile-friendly workspace with soft liquid-glass surfaces and subtle motion.

## Run on Windows

1. Install Node.js LTS: https://nodejs.org/
2. Extract the entire project folder (do not open `public/index.html` directly).
3. Double-click `Start_DIAUMI_16.bat`.
4. On first launch it installs dependencies and opens `http://localhost:3000`.
5. Create an account. Ask a friend to create another account on the same running app/server, then search their username and send a request.

Keep the terminal window open while using the app.

## Phase 1 features

- Account registration and sign-in (passwords hashed with bcrypt).
- Search users by username/name; send, accept and decline friend requests.
- One-to-one real-time text messaging using Socket.IO. Messages are saved in local `data.json`.
- Personal profile (display name, short bio, optional avatar image URL).
- Post text and an optional small image to the shared circle feed; like posts.
- Indian song discovery list based on the requested tracks. The app looks up track metadata and playable 30-second previews through Apple's public iTunes Search API where available. If no preview is available, use the outbound track/search link.
- Optional DIAUMI AI chat through an OpenAI-compatible API. The social features do not require an AI key.
- Responsive mobile layout and light/dark toggle.

## Important limitations / production requirements

- This is a Phase 1 prototype, not a production-secure public social network. `data.json` is a local JSON store; it is suitable for testing, not concurrent production workloads. Use PostgreSQL, persistent sessions, HTTPS, rate limits, abuse reporting, moderation, backups and account deletion before public launch.
- To message a friend, both accounts must exist on the same server. For real-time messages between different devices/locations, deploy this app to a public HTTPS host. `localhost` is only accessible on your own computer.
- The current profile photo field accepts an image URL, not a permanent file upload. Post images are stored as data URLs in the local JSON file and are limited to about 1 MB.
- Music previews are short samples, not full tracks. Full playback depends on licensing and the linked service. Some requested tracks may not have an iTunes preview in India; those show an external search/open link instead. The app does not bypass music copyright or provide pirated downloads.
- Live Instagram trending audio is not included in this phase. Trend status needs a permitted live data source; the app does not label tracks as currently viral without verification.
- Voice/video calls, group chats, comments, notifications, private media vault, end-to-end encryption and persistent cloud media are not included yet.
- The attached uploads contained reference screenshots and a creator-profile markdown file, but no standalone logo PNG was present. A temporary DIAUMI monogram SVG is included at `public/diaumi-mark.svg`; replace it with the final supplied logo when available.

## AI configuration — Ollama by default

The project is ready to use a local Ollama model. Install Ollama, then run this once:

```powershell
ollama pull llama3.2
```

Start DIAUMI normally. The default `.env.example` already points to `http://127.0.0.1:11434/v1`, so no API key is needed for local Ollama.

For a hosted OpenAI-compatible provider, edit `.env` and supply your own private key:

```env
AI_API_KEY=your_private_key_here
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=your_available_model_here
PORT=3000
SESSION_SECRET=use-a-long-random-secret
```

Do not paste API keys into chat, frontend files, screenshots or a public repository. API billing is separate from ChatGPT subscriptions. If you use another provider, set its documented OpenAI-compatible base URL and a model available to your account.

## Data

User accounts, friend relationships, messages, posts and likes are written to `data.json` in this project folder. Back up this file if you want to preserve local test data. Do not upload it publicly; it contains personal data and password hashes.
