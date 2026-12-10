// Live smoke test: one small real call per provider. Reads keys from .env.local
// and prints only states, counts and timings (never keys or response bodies).
// Paid web search runs only with --with-websearch (it costs ScrapingBee credits).
//   npm run smoke:live
//   npm run smoke:live -- --with-websearch
import fs from "node:fs";

const env: Record<string, string> = { ...process.env } as Record<string, string>;
if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !env[m[1]]) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const UA = "ShotDesk-smoke/1.0 (newsroom rights-check tool)";
type Row = { provider: string; state: string; detail: string; ms: number };
const rows: Row[] = [];

async function timed(provider: string, fn: () => Promise<string>) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    rows.push({ provider, state: "ok", detail, ms: Date.now() - t0 });
  } catch (e) {
    const err = e as Error;
    rows.push({ provider, state: err.name === "TimeoutError" ? "timeout" : err.message.startsWith("skipped") ? "skipped" : "error", detail: err.message.slice(0, 160), ms: Date.now() - t0 });
  }
}

await timed("wikimedia-commons", async () => {
  const u = new URL("https://commons.wikimedia.org/w/api.php");
  Object.entries({ action: "query", format: "json", generator: "search", gsrsearch: "filetype:bitmap Shibuya Station", gsrnamespace: "6", gsrlimit: "5", prop: "imageinfo", iiprop: "extmetadata", origin: "*" }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { query?: { pages?: Record<string, unknown> } };
  return `${Object.keys(j.query?.pages ?? {}).length} files with licence metadata`;
});

await timed("openverse", async () => {
  const r = await fetch("https://api.openverse.org/v1/images/?q=Shibuya%20Station&page_size=5", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { result_count: number; results: Array<{ license: string }> };
  return `${j.results.length} results (licences: ${[...new Set(j.results.map((x) => x.license))].join(", ")})`;
});

await timed("gemini", async () => {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new Error("skipped: GEMINI_API_KEY not set");
  const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  let r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ model, input: "Reply with the single word: ready", store: false }),
    signal: AbortSignal.timeout(30000),
  });
  if (r.ok) {
    const j = (await r.json()) as { steps?: Array<{ type?: string; content?: Array<{ text?: string }> }> };
    const t = (j.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []).map((c) => c.text ?? "").join("");
    return `${model} answered “${t.trim().slice(0, 20)}” (Interactions API)`;
  }
  if (r.status !== 404) throw new Error(`HTTP ${r.status} from ${model} (Interactions API)`);
  r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ parts: [{ text: "Reply with the single word: ready" }] }] }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${model}`);
  const j = (await r.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return `${model} answered “${(j.candidates?.[0]?.content?.parts?.[0]?.text ?? "").trim().slice(0, 20)}”`;
});

await timed("web-search (ScrapingBee)", async () => {
  if (!process.argv.includes("--with-websearch")) throw new Error("skipped: pass --with-websearch (uses paid credits)");
  const key = env.SCRAPINGBEE_API_KEY;
  if (!key) throw new Error("skipped: SCRAPINGBEE_API_KEY not set");
  const u = new URL("https://app.scrapingbee.com/api/v1/store/google");
  u.searchParams.set("api_key", key);
  u.searchParams.set("search", "Shibuya Station");
  u.searchParams.set("search_type", "news");
  const r = await fetch(u, { signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { news_results?: unknown[]; organic_results?: unknown[] };
  return `${(j.news_results ?? j.organic_results ?? []).length} results`;
});

console.log(`ShotDesk live smoke — ${new Date().toISOString()}`);
for (const r of rows) console.log(`${r.state.padEnd(8)} ${r.provider.padEnd(26)} ${String(r.ms).padStart(6)} ms  ${r.detail}`);
process.exitCode = rows.some((r) => r.state === "error" || r.state === "timeout") ? 1 : 0;
