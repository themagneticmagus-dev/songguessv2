# Deploying SongGuess to Vercel

SongGuess is a full-stack multiplayer music guessing game using Express, WebSockets, and Vite + React.

## Deployment Notes for Vercel

1. **Static Frontend + Serverless API**: Vercel hosts the compiled React frontend from `dist/` and routes `/api/*` requests to the Node.js serverless handler in `api/index.ts`.
2. **Automatic REST & Polling Fallback**: On Vercel Serverless Functions (where persistent WebSockets aren't available), SongGuess automatically switches to REST actions (`/api/rooms/:code/action`) and lightweight HTTP polling (`/api/rooms/:code/state`) so every lobby setting, mode toggle, and game round works cleanly. For instant sub-second WebSocket sync across multiple devices and larger local audio uploads, deploy to a persistent container host such as **Render**, **Fly.io**, **Railway**, or **Google Cloud Run**.
3. **Upload Limit**: Vercel limits request bodies to ~4.5 MB, so for large audio files use direct HTTPS audio URLs or YouTube playlists instead of local uploads.

## Quick Deploy Steps

1. Push your repository to GitHub.
2. Import the repository in Vercel.
3. (Optional) Set environment variables (such as `YOUTUBE_API_KEY`) in Vercel Project Settings -> Environment Variables.
4. Deploy!
