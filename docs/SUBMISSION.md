# ShotDesk: submission note

Challenge: *Fetch Real, Rights-Safe Visuals for Breaking News* (Magicroll).
Build date: 10 December 2026.
Live: https://shotdesk-amber.vercel.app (Vercel, with Neon Postgres in us-east-1). Open access with no password, at the owner's request.

## Level reached

The full path runs end to end for real, with live providers, on a story from the day of the build:

**fresh script → incident, place and local time → local-language search → rights decisions → sentence pairing → editor approval → revision invalidation → Tamil and Urdu reader editions → export with server recheck**

That includes all three signature interactions (Challenge, What changed?, The missing shot), the taxonomy, the 22-language catalogue plus more, the reader view, translation checks, contributor tokens and the export recheck.

What is **not** reached:
- No fluent speaker has reviewed any machine translation. All machine editions show "awaiting fluent review".
- Reverse-image search is not wired to a live provider. Earliest-appearance evidence is only used when a source states it.
- The editor interface is fully translated only where a catalogue exists. See [LANGUAGE_COVERAGE.md](LANGUAGE_COVERAGE.md).

## Live run (real, not fixture)

**Story:** a car caught fire at the main gate of the National Assembly in Seoul shortly before 1 p.m. KST on 10 December 2026. The driver was hospitalised. I wrote the script myself in English from these public reports:
- Yonhap: https://www.yna.co.kr/view/AKR20261210111600004
- Yonhap News TV: https://www.yonhapnewstv.co.kr/news/MYH20261210133852Hq5
- Korea JoongAng Daily: https://www.koreajoongangdaily.com/korea/car-bursts-into-flames-at-national-assembly-gate-injuring-driver/13016752
- SBS (English): https://news.sbs.co.kr/english/article.do?news_id=N1008886814 and https://news.sbs.co.kr/english/article.do?news_id=N1008886860
- Reuters/Yonhap via Yahoo: https://uk.news.yahoo.com/south-korean-police-investigate-car-060257949.html
- Anadolu morning briefing: https://aa.com.tr/en/world/morning-briefing-dec-10-2026/4153846

**What ShotDesk did:**

| Step | Result |
|---|---|
| Analysis (Gemini `gemini-3.5-flash-lite`) | Seoul, South Korea, time zone Asia/Seoul. Desk: Public safety, fire and rescue. Event time 2026-12-10 13:00, at **hour** precision (from "shortly before 1 p.m. today", not invented to the minute). Search languages: Korean and English. 5 sentences, with attribution ("Yonhap reported", "Police said") and negation ("have not yet confirmed") kept on the claims. |
| Web and news search (ScrapingBee Google) | Korean query `국회 차량 화재`: 10 results. English query: 10 results. |
| Korean news pages (Yonhap, JTBC, YTN, Hankyoreh, Kyunghyang, Munhwa, Yonhap TV, Channel A) | All **excluded** (agency or other channel, all rights reserved, or unknown owner). They are used as **evidence for the claims**, never as visuals. |
| Wikimedia Commons, Openverse | No incident photo with usable rights exists, so **no current visual was invented**. Searches for the main gate returned zero results. The search then broadened to `National Assembly Seoul`, always keeping the place name, and found 6 CC BY-SA Commons photos (Blue). Openverse returned 5 results, mostly NC/ND, which were held. |
| Run state | Completed: 19 candidates, 7 cleared, 12 rejected or held. Each provider call is logged with its own state (ok, zero-results or cache) and timing. |
| Pairing | Each cleared photo was proposed as a **context** shot with a persistent **FILE IMAGE** label. Captions name the place only when the photo's own metadata supports it. |
| Approval and export | 5 lines approved. Export 1 was **refused** because the browser tab was stale. Export 2 included 4 shots and blocked 1: a CC BY-SA photo cropped to 9:16 counts as an adaptation, and the crop would also cut off the FILE IMAGE label. |
| What changed? | Revision 2 was a deliberate **test edit**: "Police suspect" became "Police said", and 1:16 p.m. became 1:30 p.m. It is not a factual correction; the real reports say 1:16 p.m. Only the two edited lines were re-evaluated, and the approval on line 1 stayed active. |
| Reader editions | Tamil and Urdu machine editions with automatic checks. Urdu renders right-to-left in Noto Nastaliq. Switching the reader language did **not** start a new incident search (still 1 search run). |

Export files were inspected by hand: `shot-list.txt`, `manifest.json`, `credits.txt` and `subtitles-ur.srt`. The Urdu subtitles carry RTL embedding marks. `timing` is `null` until an editor sets it. Social references appear only in their own link list.

## Fixture data (labelled, fictional)

`Open the labelled fixture demo` creates a **fictional** Spanish script about a substation fire near Shibuya Station, with a frozen reference time of 2026-12-10T00:30Z. Its eight fixture assets each exercise one rule: CC BY, CC0, an old repost, an agency credit, an explicit synthetic image, no author, NC, and a social link. Its Tamil and Urdu translations were **recorded once from the live model** (`tests/live/record-fixture-translations.test.ts`) and replayed. They are labelled `FIXTURE recorded`. Fixture stories cannot run live searches.

## Sources and tools

| Use | Source or tool |
|---|---|
| Script understanding, image reading, translation drafts and back-translation | Google Gemini REST via the Interactions API, falling back to `generateContent` (`gemini-3.5-flash-lite`, then `gemini-flash-lite-latest` after retries) |
| Incident discovery, free first | Google News RSS (last 48 hours, exact publication times; links are Google redirects, kept as dated headlines and not opened) and Bing News RSS (real article links, opened and inspected; Bing's thumbnails are never used). Keyless |
| Incident discovery, fallback | Tavily news search (optional key), then Google results via the ScrapingBee Google API. Both are used only when the free feeds return fewer than four leads. Capped per run, cached for 30 minutes |
| Openly licensed context images | Wikimedia Commons API (`extmetadata` licences); Openverse API |
| Article reading | ShotDesk's own bounded page reader (URL validation, redirect re-checks, size and time caps; reads `og:`/JSON-LD metadata only). Jina Reader as a fallback for pages it cannot open, for title and date only |
| Old or stand-in pictures | Caption and title check for "file photo", "representative image", archive or stock wording (English and nine Indian languages) and earlier years. Applies to incident use only |
| AI-image detection (Test a visual) | Explicit disclosures in captions, credits and Commons categories. Sightengine `genai` score only when its keys are set; otherwise "not checked", never an invented probability |
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, zod, `node:sqlite` |
| Fonts | Noto families per script, via `next/font` |
| Tests | Vitest, Playwright (system Chrome) |
| Build assistant | Claude Code (Claude Opus 5.5) |

## Tests run (exact results)

| Suite | Mode | Result |
|---|---|---|
| `npm test`: `tests/unit/domain.test.ts` (36), `tests/unit/fixture-flow.test.ts` (13), `tests/unit/news-feeds.test.ts` (3) | Fixture and deterministic. Time frozen, live providers off | **52 passed** |
| `npm run test:e2e`: editor, reader (Tamil → Urdu RTL, uncovered language), contributor | Fixture stories in a real browser. Desktop Chrome and Pixel 7 emulation | **8 passed** |
| `tests/live/record-fixture-translations.test.ts` | **Live** Gemini | passed (recorded 7 Tamil and 7 Urdu items) |
| `npm run smoke:live` | **Live** Commons, Openverse, Gemini (web search skipped to save credits) | 3 ok, 1 skipped |
| Live Seoul run above | **Live**, all providers | completed (see table) |
| Seoul re-run with the free news feeds (local, 2026-12-10) | **Live** Google News RSS (15 results), Bing News RSS (1), Commons, Openverse | completed in 39 s; no paid search used |
| Test a visual (local) | **Live** Commons and a news page | CC BY-SA file from 2023 → context only; disclosed AI-generated file → rejected; another outlet's photo → rejected; social link → link only |
| `npm run typecheck`, `npm run lint` | — | clean |
| Hosted checks on Vercel and Neon (API) | **Live** deployment | sign-in, fixture story, workspace, Tamil and Urdu reader, edition, export, contributor upload |

Acceptance cases covered by automated tests:
- Cases 1–14, 17, 19–25, 27–30 and 32 are covered directly in `tests/unit` and `tests/e2e`.
- Cases 15, 16 and 21 are covered by the contributor tests.
- Cases 9, 23 and 31 are covered by the revision tests.
- Case 18 (provider timeout, partial and zero-result states) is covered by the run-state code and was seen in the live run as zero-results and cache. A timeout was not forced live.
- Case 26 is covered for Hindi and Kannada by deterministic checks.
- Case 33 (all 22 scheduled languages) is reported per capability in [LANGUAGE_COVERAGE.md](LANGUAGE_COVERAGE.md).

## Limitations, stated plainly

- Rights labels are indicative. A human editor reviews every visual before publication, and nothing here is legal clearance.
- Automatic translation checks catch dropped numbers, negation, qualifiers, attribution and names. They are **not** a review of linguistic quality. Checks that can only be confirmed through back-translation are marked "a fluent reviewer must confirm", never "pass".
- No automated whole-web reverse-image search is connected (no free one exists). Test a visual says "not checked" for it and points to a manual TinEye or Lens check.
- No verification here searches the whole Internet. Earliest-appearance evidence comes only from sources that ShotDesk actually read.
- The hosted demo is deliberately open (no editor password, owner's choice). This departs from the spec rule against login bypasses in hosted production; it is one explicit setting (`SHOTDESK_OPEN_ACCESS=1`), not a development bypass, and setting `EDITOR_PASSWORD` closes it again.
- Local runs use SQLite. The hosted copy uses Neon Postgres through a synchronous worker bridge, which is correct but not built for heavy traffic.
- The Gemini key hit its quota (HTTP 429) late in the build. Until it resets, script analysis falls back to the keyword heuristic and says so, and new machine editions are unavailable. Language catalogue generation also stopped part-way (see the coverage page).
