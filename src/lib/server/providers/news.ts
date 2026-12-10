import "server-only";
import { apiFetch, safeFetch } from "../net";
import { SearchProviderError, type WebLead } from "./websearch";

// Free, recency-first incident discovery. Results are LEADS: dated headlines
// with a publisher. They are evidence that something was reported, never a
// rights basis for any picture.
//
// - Google News RSS: keyless, exact publication time, publisher domain. Item
//   links are Google redirect pages, so they are kept as dated headlines and
//   not opened.
// - Bing News RSS: keyless; the item link carries the real article URL, which
//   is opened and inspected like any other page. Bing's thumbnail proxy
//   (News:Image) is never used.
// - Tavily: optional (TAVILY_API_KEY), used only when the free feeds are thin.
// - Jina Reader: optional reading fallback for pages ShotDesk's own reader
//   cannot open (anonymous use works at a low rate; JINA_API_KEY raises it).

const XML_ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };
function xml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (XML_ENT[e.toLowerCase()] ?? m),
    )
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function tag(item: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(item);
  return m ? xml(m[1]) : null;
}
function host(u: string | null): string | null {
  if (!u) return null;
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
function iso(d: string | null): string | null {
  if (!d) return null;
  const t = Date.parse(d);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
function items(body: string): string[] {
  return body.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
}

async function feed(url: string, label: string): Promise<string> {
  let r;
  try {
    r = await safeFetch(url, { timeoutMs: 15_000, maxBytes: 1_500_000, headers: { "user-agent": "Mozilla/5.0 (compatible; ShotDesk/1.0; newsroom verification)" } });
  } catch (e) {
    const err = e as Error;
    throw new SearchProviderError(err.name === "TimeoutError" ? `${label} timed out` : `${label} unreachable: ${err.message}`, err.name === "TimeoutError" ? "timeout" : "unavailable");
  }
  if (r.status === 429) throw new SearchProviderError(`${label} rate-limited this server`, "unavailable");
  if (r.status !== 200) throw new SearchProviderError(`${label} HTTP ${r.status}`, r.status >= 500 ? "unavailable" : "error");
  return r.body;
}

const lang2 = (l: string) => (l.split("-")[0] || "en").toLowerCase();

/** Google News RSS search, restricted to the last `days` days. */
export async function googleNews(query: string, lang: string, countryCode: string | null, days = 2): Promise<WebLead[]> {
  const hl = lang2(lang);
  const gl = (countryCode || "US").toUpperCase();
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:${days}d`)}&hl=${hl}&gl=${gl}&ceid=${gl}:${hl}`;
  const body = await feed(url, "Google News RSS");
  return items(body)
    .slice(0, 15)
    .map((it): WebLead | null => {
      const link = tag(it, "link");
      if (!link || !/^https:\/\/news\.google\.com\//.test(link)) return null;
      const srcUrl = /<source[^>]*url="([^"]+)"/i.exec(it)?.[1] ?? null;
      const source = tag(it, "source");
      let title = tag(it, "title") ?? "";
      if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
      return { title: title.slice(0, 300), url: link, source, domain: host(srcUrl), dateText: tag(it, "pubDate"), publishedAt: iso(tag(it, "pubDate")), snippet: null, kind: "news", via: "google-news", openable: false };
    })
    .filter((x): x is WebLead => !!x);
}

/** Bing News RSS search. The article URL is taken from the click-through link's `url` parameter. */
export async function bingNews(query: string, lang: string, countryCode: string | null): Promise<WebLead[]> {
  const params = new URLSearchParams({ q: query, format: "rss", setlang: lang2(lang) });
  if (countryCode) params.set("cc", countryCode.toLowerCase());
  const body = await feed(`https://www.bing.com/news/search?${params}`, "Bing News RSS");
  return items(body)
    .slice(0, 15)
    .map((it): WebLead | null => {
      const link = tag(it, "link");
      if (!link) return null;
      let real = link;
      try {
        const u = new URL(link);
        if (/bing\.com$/i.test(u.hostname)) real = u.searchParams.get("url") ?? "";
      } catch {
        return null;
      }
      if (!/^https?:\/\//.test(real)) return null;
      return { title: (tag(it, "title") ?? "").slice(0, 300), url: real, source: tag(it, "News:Source"), domain: host(real), dateText: tag(it, "pubDate"), publishedAt: iso(tag(it, "pubDate")), snippet: (tag(it, "description") ?? "").slice(0, 400) || null, kind: "news", via: "bing-news", openable: true };
    })
    .filter((x): x is WebLead => !!x);
}

/** Tavily news search (optional key). */
export async function tavilyNews(query: string, apiKey: string, days = 2): Promise<WebLead[]> {
  let res: Response;
  try {
    res = await apiFetch("https://api.tavily.com/search", {
      method: "POST",
      timeoutMs: 30_000,
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ query, topic: "news", days, max_results: 8, include_images: false }),
    });
  } catch (e) {
    const err = e as Error;
    throw new SearchProviderError(err.name === "TimeoutError" ? "Tavily timed out" : `Tavily unreachable: ${err.message}`, err.name === "TimeoutError" ? "timeout" : "unavailable");
  }
  if (res.status === 401 || res.status === 403) throw new SearchProviderError("Tavily rejected the key", "unavailable");
  if (res.status === 429 || res.status === 432) throw new SearchProviderError("Tavily quota or rate limit reached", "unavailable");
  if (!res.ok) throw new SearchProviderError(`Tavily HTTP ${res.status}`, res.status >= 500 ? "unavailable" : "error");
  const data = (await res.json()) as { results?: Array<{ title?: string; url?: string; content?: string; published_date?: string }> };
  return (data.results ?? [])
    .filter((r) => r.url && /^https?:\/\//.test(r.url))
    .map((r) => ({ title: (r.title ?? "").slice(0, 300), url: r.url!, source: host(r.url!), domain: host(r.url!), dateText: r.published_date ?? null, publishedAt: iso(r.published_date ?? null), snippet: (r.content ?? "").slice(0, 400) || null, kind: "news" as const, via: "tavily", openable: true }));
}

export interface JinaPage {
  url: string;
  title: string | null;
  description: string | null;
  publishedTime: string | null;
}

/** Read a page through Jina Reader (renders JavaScript). Used only when ShotDesk's own reader fails. */
export async function jinaRead(url: string, apiKey?: string | null): Promise<JinaPage> {
  const res = await apiFetch(`https://r.jina.ai/${url}`, {
    timeoutMs: 25_000,
    headers: { accept: "application/json", "x-no-cache": "true", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
  });
  if (!res.ok) throw new Error(`Jina Reader HTTP ${res.status}`);
  const j = (await res.json()) as { data?: { url?: string; title?: string; description?: string; publishedTime?: string } | null };
  if (!j.data) throw new Error("Jina Reader returned no page");
  return { url: j.data.url ?? url, title: j.data.title ?? null, description: (j.data.description ?? "").slice(0, 400) || null, publishedTime: iso(j.data.publishedTime ?? null) };
}
