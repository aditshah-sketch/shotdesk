import "server-only";
import { apiFetch } from "../net";
import { config } from "../config";

// Real web search for first-party incident discovery: Google results via
// ScrapingBee's Google API (≈10 credits per call). Results are LEADS only —
// every lead is opened and inspected before any decision.

export interface WebLead {
  title: string;
  url: string;
  source: string | null;
  domain: string | null;
  dateText: string | null;
  snippet: string | null;
  kind: "news" | "web";
  /** Exact publication time when the provider states one (RSS pubDate). */
  publishedAt?: string | null;
  /** Which provider found it. */
  via?: "scrapingbee" | "google-news" | "bing-news" | "tavily";
  /** False for redirect links that cannot be opened (Google News). */
  openable?: boolean;
}

export class SearchProviderError extends Error {
  constructor(
    message: string,
    readonly state: "error" | "timeout" | "unavailable" | "not-configured",
  ) {
    super(message);
  }
}

// Google UI language / country for a source language (best effort; others fall back to no country).
const GL: Record<string, string> = { ja: "jp", ko: "kr", zh: "cn", es: "es", fr: "fr", de: "de", pt: "br", it: "it", ru: "ru", ar: "sa", tr: "tr", id: "id", th: "th", vi: "vn", nl: "nl", pl: "pl", uk: "ua", he: "il", fa: "ir", hi: "in", bn: "in", ta: "in", te: "in", kn: "in", ml: "in", mr: "in", gu: "in", pa: "in", ur: "pk", ne: "np", en: "" };

export async function webSearch(query: string, lang: string, kind: "news" | "web", countryCode?: string | null): Promise<WebLead[]> {
  const { apiKey } = config.scrapingbee();
  if (!apiKey) throw new SearchProviderError("SCRAPINGBEE_API_KEY is not set", "not-configured");
  const params = new URLSearchParams({
    api_key: apiKey,
    search: query,
    language: lang.split("-")[0] || "en",
    nb_results: "10",
    search_type: kind === "news" ? "news" : "classic",
  });
  const cc = (countryCode ?? GL[lang.split("-")[0]] ?? "").toLowerCase();
  if (cc) params.set("country_code", cc);
  let res: Response;
  try {
    res = await apiFetch(`https://app.scrapingbee.com/api/v1/store/google?${params}`, { timeoutMs: 75_000 });
  } catch (e) {
    throw new SearchProviderError((e as Error).name === "TimeoutError" ? "Web search timed out after 75s" : `Web search unreachable: ${(e as Error).message}`, (e as Error).name === "TimeoutError" ? "timeout" : "unavailable");
  }
  if (res.status === 401) throw new SearchProviderError("Web search rejected the key or the account is out of credits", "unavailable");
  if (res.status === 429) throw new SearchProviderError("Web search concurrency/rate limit reached", "unavailable");
  if (!res.ok) throw new SearchProviderError(`Web search HTTP ${res.status}`, res.status >= 500 ? "unavailable" : "error");
  const data = (await res.json()) as {
    news_results?: Array<Record<string, unknown>>;
    organic_results?: Array<Record<string, unknown>>;
    top_stories?: Array<Record<string, unknown>>;
  };
  const rows = kind === "news" ? [...(data.news_results ?? []), ...(data.top_stories ?? [])] : (data.organic_results ?? []);
  const seen = new Set<string>();
  const out: WebLead[] = [];
  for (const r of rows) {
    const url = String(r.link ?? r.url ?? "");
    if (!/^https?:\/\//.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title: String(r.title ?? "").slice(0, 300),
      url,
      source: (r.source as string | undefined) ?? null,
      domain: (r.domain as string | undefined) ?? (() => { try { return new URL(url).hostname; } catch { return null; } })(),
      dateText: (r.date as string | undefined) ?? (r.relative_date as string | undefined) ?? null,
      snippet: ((r.snippet as string | undefined) ?? (r.description as string | undefined) ?? null)?.slice(0, 400) ?? null,
      kind,
    });
  }
  return out;
}

/** Convert Google's relative date ("3日前", "12 hours ago", "2 days ago") to an approximate ISO date with day precision. */
export function relativeDateToIso(text: string | null, now = new Date()): string | null {
  if (!text) return null;
  const t = text.trim();
  const abs = Date.parse(t);
  if (!Number.isNaN(abs) && /\d{4}/.test(t)) return new Date(abs).toISOString().slice(0, 10);
  const m = /(\d+)\s*(分|時間|日|週間|か月|min|minute|hour|hr|day|week|month|mes|día|hora|semana)/i.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  const d = new Date(now);
  if (/分|min/.test(unit)) d.setMinutes(d.getMinutes() - n);
  else if (/時間|hour|hr|hora/.test(unit)) d.setHours(d.getHours() - n);
  else if (/日|day|día/.test(unit)) d.setDate(d.getDate() - n);
  else if (/週間|week|semana/.test(unit)) d.setDate(d.getDate() - 7 * n);
  else if (/か月|month|mes/.test(unit)) d.setMonth(d.getMonth() - n);
  return d.toISOString().slice(0, 10);
}
