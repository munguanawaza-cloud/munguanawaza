# MUNGU ANA WEZA — Official Web Platform

- **Domain:** https://munguanaweza.com
- **Location:** Kolwezi, Lualaba, Democratic Republic of the Congo
- **Runtime:** Node.js + Express + Vite
- **Deployment:** Render (see `render.yaml`)

## Build and run

```bash
npm install
npm run build
npx tsx server.ts
```

The server listens on `process.env.PORT` (default `3000`) and serves the Vite `dist/` output in production. Configure `GEMINI_API_KEY` in the hosting provider to enable live AI responses; without it, the existing standby response is used.
