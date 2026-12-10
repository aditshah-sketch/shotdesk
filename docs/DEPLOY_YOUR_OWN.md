# Deploy your own copy on Vercel

This guide sets up a separate ShotDesk on your own free Vercel account. Your copy has its own URL, logs, settings and database. It does not change the main site at https://shotdesk-amber.vercel.app.

Pushing to `main` on `aditshah-sketch/shotdesk` still deploys the **main** site. Work on a branch when you don't want to change it.

## 1. Accounts you need (all free tiers)

| Service | What it's for | Where to get it |
|---|---|---|
| Vercel (Hobby) | Hosting | https://vercel.com/signup, signing up with GitHub |
| Neon | Postgres database | https://neon.tech: create a project in **AWS us-east-1** (close to Vercel's default region) |
| Google AI Studio | Gemini key: script analysis, image reading, translation | https://aistudio.google.com/apikey |
| ScrapingBee (optional) | Google web and news search | https://www.scrapingbee.com: you can leave it out, and ShotDesk then searches only Commons and Openverse |

Use your **own** keys and database. Never commit them: `.env*` files are git-ignored, except `.env.example`.

## 2. Create the Vercel project

Option A, through the dashboard (auto-deploys on push):

1. Vercel → **Add New → Project** → import `aditshah-sketch/shotdesk`.
   - If the repo isn't listed, fork it to your own GitHub account and import the fork instead.
2. Leave Framework as **Next.js** and Root Directory as `.`.
3. Add the environment variables from step 3 **before** the first deploy, or redeploy after adding them.

Option B, from your own clone with the CLI (no Git connection needed):

```bash
npm i -g vercel
```

```bash
vercel link
```

```bash
vercel deploy --prod --archive=tgz
```

`--archive=tgz` uploads the project as one file. Use it if the normal file upload keeps failing with `fetch failed`.

## 3. Environment variables (Production)

| Name | Value |
|---|---|
| `DATABASE_URL` | Your Neon **pooled** connection string. **Required on Vercel**: without it, data sits in each instance's temporary `/tmp` and disappears between requests. |
| `GEMINI_API_KEY` | Your Gemini key |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | `gemini-flash-lite-latest` |
| `SCRAPINGBEE_API_KEY` | Optional |
| `SCRAPINGBEE_MAX_SEARCHES_PER_RUN` | `3` |
| `NEWSROOM_NAME` | Any name. Contributors see it and it appears in exports. |
| `EDITOR_PASSWORD` | A password for the editor. **Or** leave it out and set `SHOTDESK_OPEN_ACCESS=1` to make the editor open to anyone with the link. |

On a hosted copy with **neither** `EDITOR_PASSWORD` nor `SHOTDESK_OPEN_ACCESS=1`, the editor stays locked. That is deliberate.

The database tables are created automatically on the first request.

## 4. Check it

1. Open `https://<your-project>.vercel.app/api/health`. It should return `"ok": true` and show which providers are on.
2. Open the home page and click **Open the labelled fixture demo**. It needs no keys.
3. Paste a real script and click **Find visuals** to test the live path. This uses your Gemini and ScrapingBee quota.

## Local development

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

Locally, ShotDesk uses SQLite in `.data/` unless you set `DATABASE_URL`. Run `npm test` before pushing. The README lists the other test commands.
