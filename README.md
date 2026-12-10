# ShotDesk

ShotDesk finds real visuals you have the rights to use for breaking-news scripts. It also publishes global stories in Indian regional languages.

You paste a script in any language and ShotDesk does the following:
- works out where and when the incident happened, in the incident's own time zone;
- searches in the incident's local languages;
- gives every candidate visual a rights label (Green, Blue, Yellow, Hold, Excluded or Link-only);
- pairs eligible visuals with the exact script sentence they can support;
- produces an approved shot list, a JSON manifest, a credit sheet and subtitles in the reader's language and script.

An editor approves every shot. Rights labels are indicative, not legal clearance.

These five values are set independently:
- incident location
- script language
- source-search languages
- editor interface language
- reader language and script

So, for example, a Spanish script about a fire in Tokyo is searched in Japanese and English, and read in Tamil or Urdu.

## Signature interactions

- **Challenge this shot.** Open any proposed shot to see why it fits that sentence. Every element (event, date, place, action, attribution, count, rights) is marked as supported, unknown, contradicted or not required. A count backed by a source quote is never "contradicted" just because the photo shows fewer items.
- **What changed?** Edit the script and ShotDesk lines up the sentences. Only pairings, approvals and translated items that depended on a changed line become invalid. A stale browser tab cannot export.
- **Test a visual.** Paste any news page, Commons file or social link at `/check`. ShotDesk runs the rights, date, old-picture-wording and authenticity checks on that one item and lists each result with its reason, so a judge can try their own planted fake or old photo.
- **The missing shot.** For a sentence with no usable visual, draft a request and generate a single-use private link. You send the link yourself: ShotDesk never contacts anyone. The contributor's mobile page records a scoped permission grant. Their upload is stored privately until an editor accepts it.

## Run it

Requirements: Node 22.5 or later (it uses the built-in `node:sqlite`; tested on Node 24) and npm.

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

Open http://localhost:3400.

- **No keys:** the labelled fixture demo still works. Click **Open the labelled fixture demo** on the home page. It is a fictional incident, clearly marked, and makes no live calls.
- **Live mode:** set `GEMINI_API_KEY` (analysis, vision, translation). Incident news comes first from Google News RSS and Bing News RSS, which need no key. Tavily (`TAVILY_API_KEY`) and the paid Google search (`SCRAPINGBEE_API_KEY`) are used only when the free feeds return fewer than four leads. Wikimedia Commons and Openverse need no key.
- **Editor password:** set `EDITOR_PASSWORD` to require sign-in. In a hosted production setup (a production build on Vercel, or with `SHOTDESK_HOSTED=1`), editor routes refuse all access until a password is set, unless the owner explicitly sets `SHOTDESK_OPEN_ACCESS=1`.

### Environment

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Script analysis, image reading and translation (server-only). Calls go through Gemini's Interactions API (newer keys accept only this) and fall back to `generateContent` for older keys. If the primary model is overloaded, ShotDesk retries and then switches to the fallback model. |
| `SCRAPINGBEE_API_KEY`, `SCRAPINGBEE_MAX_SEARCHES_PER_RUN` | Paid Google news search, used only when the free feeds are thin; capped per run (default 3) |
| `TAVILY_API_KEY` | Optional news search, tried before the paid search when the free feeds are thin |
| `JINA_API_KEY` | Optional. Jina Reader reads pages ShotDesk's own reader cannot open (title and date only, never images). Works without a key at a low rate |
| `SIGHTENGINE_API_USER`, `SIGHTENGINE_API_SECRET` | Optional AI-image detector for **Test a visual**. Without it, only explicit AI disclosures are checked and no score is shown |
| `EDITOR_PASSWORD`, `SHOTDESK_HOSTED` | Editor sign-in (HMAC-signed cookie); `SHOTDESK_HOSTED=1` marks a public production host |
| `NEWSROOM_NAME` | Newsroom name shown to contributors and in exports |
| `DATABASE_URL` | Postgres connection string. When set, it replaces SQLite (used on Vercel with Neon) |
| `SHOTDESK_DATA_DIR` | Location of the SQLite database and private uploads (default `.data`) |
| `SHOTDESK_DISABLE_LIVE=1` | Turns off every live provider (used by the tests) |

### Hosted on Vercel

Live at **https://shotdesk-amber.vercel.app**. At the owner's request, this deployment is **fully open**: no password, `SHOTDESK_OPEN_ACCESS=1`. Anyone with the link can use the editor, run live searches (which spend the provider credits) and see contributor uploads. To lock it again, set `EDITOR_PASSWORD` and remove `SHOTDESK_OPEN_ACCESS`.

When `DATABASE_URL` is set, ShotDesk stores everything in Postgres (Neon) instead of SQLite, including contributor uploads, so every serverless instance sees the same data. The store keeps its synchronous API: queries run on a worker thread that holds one connection, and the calling thread waits for each answer. That is simple and correct, but slower than a native async driver (a page makes a few dozen round trips of about 5–20 ms each).

```bash
vercel deploy --prod --archive=tgz
```

Production variables: `DATABASE_URL`, `GEMINI_*`, `SCRAPINGBEE_*`, `NEWSROOM_NAME`, `SHOTDESK_OPEN_ACCESS=1` (or `EDITOR_PASSWORD` to require sign-in). `VERCEL=1` is set by the platform and switches the editor routes into hosted mode.

To run your own copy on a separate Vercel account, see [docs/DEPLOY_YOUR_OWN.md](docs/DEPLOY_YOUR_OWN.md).

### Single-instance deployment

ShotDesk stores data in a SQLite file and keeps uploads on local disk. Deploy it as a **single long-running Node instance** with a persistent volume:

```bash
npm run build && SHOTDESK_HOSTED=1 EDITOR_PASSWORD=… SHOTDESK_DATA_DIR=/var/lib/shotdesk npm start
```

Serverless platforms with ephemeral file systems are not supported unless you swap the store in `src/lib/server/db.ts`.

## Tests

| Command | What it covers |
|---|---|
| `npm test` | 48 deterministic unit and fixture-flow tests. Time is frozen and live providers are off. Expected results are written from the spec, not from model output. |
| `npm run test:e2e` | Playwright browser tests, desktop and mobile: editor, reader Tamil → Urdu RTL, contributor link |
| `npx vitest run -c vitest.live.config.mts` | Live integration tests (real keys; records fixture translations) |
| `npm run smoke:live` | Live smoke run across providers |
| `npm run typecheck`, `npm run lint` | TypeScript and ESLint |

The latest results are listed in [docs/SUBMISSION.md](docs/SUBMISSION.md).

## Layout

```
src/lib/domain/       Rules with no side effects: rights, pairing, time, text, revisions, translation checks, export gate, languages, taxonomy
src/lib/server/providers/  Gemini, Wikimedia Commons, Openverse, ScrapingBee, page reader (bounded, validated URLs)
src/lib/server/       SQLite store, services (analyse, search, decide, editions, contributor, export), HTTP helpers
src/app/              Pages (intake, story index, workspace, reader, contributor, language coverage) and API routes
tests/unit, tests/e2e, tests/live
docs/                 Submission note, walkthrough, language coverage
```

## Safety rules the code enforces

- Provider keys live only on the server. Logs redact long tokens.
- Outbound URLs are validated: no private, loopback or link-local hosts. Redirects are rechecked on every hop, and sizes and times are capped.
- Social posts are stored as **credited text links only**. ShotDesk never fetches, embeds, screenshots, thumbnails or proxies their media.
- Agency, stock, unknown-owner and explicitly synthetic images are excluded. NC and ND licences are held. Missing credentials never produce an invented authenticity percentage.
- Fixture and live data are stored separately and labelled. A fixture story cannot run a live search.
- Contributor uploads are stored in private storage, outside `public/`, and served only to editors with `no-store`. Only a hash of each link token is kept, and each link works once.
