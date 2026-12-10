import "server-only";
import { apiFetch } from "../net";
import { stripHtml } from "@/lib/domain/text";
import { detectExplicitSynthetic, normalizeLicense } from "@/lib/domain/rights";
import { parseSourceTime, type TimeValue } from "@/lib/domain/time";
import type { LicenseInfo } from "@/lib/domain/types";

// Wikimedia Commons (MediaWiki API). We inspect the FILE PAGE metadata, not
// search snippets: creator (Artist), uploader and first upload, original date,
// licence name/version/URL, usage terms and categories. Uploader ≠ creator.

const API = "https://commons.wikimedia.org/w/api.php";
const UA = "ShotDesk/0.1 (newsroom visual verification hackathon demo; contact via repository)";

export interface CommonsFile {
  pageId: number;
  title: string;
  pageUrl: string;
  mediaUrl: string;
  thumbUrl: string | null;
  mime: string;
  width: number | null;
  height: number | null;
  description: string | null;
  creator: string | null;
  creditLine: string | null;
  uploader: string | null;
  firstUploader: string | null;
  firstUploadAt: string | null;
  license: LicenseInfo;
  captureAt: TimeValue;
  postedAt: TimeValue;
  categories: string[];
  syntheticDisclosure: string | null;
  restrictions: string | null;
  fields: Record<string, string>;
}

type ExtMeta = Record<string, { value: string } | undefined>;

async function call(params: Record<string, string>, timeoutMs = 15_000): Promise<unknown> {
  const qs = new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  const res = await apiFetch(`${API}?${qs}`, { headers: { "user-agent": UA, "api-user-agent": UA }, timeoutMs });
  if (!res.ok) throw new Error(`Commons HTTP ${res.status}`);
  return res.json();
}

function ev(m: ExtMeta, k: string): string | null {
  const v = m[k]?.value;
  if (v == null || v === "") return null;
  return stripHtml(String(v)) || null;
}

export async function searchCommons(query: string, limit = 8): Promise<CommonsFile[]> {
  const data = (await call({
    action: "query",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: String(Math.min(limit, 20)),
    prop: "imageinfo|categories",
    iiprop: "url|extmetadata|user|timestamp|mime|size",
    iiurlwidth: "640",
    cllimit: "max",
    clshow: "!hidden",
  })) as { query?: { pages?: Array<Record<string, unknown>> } };
  const pages = data.query?.pages ?? [];
  pages.sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0));
  return pages.map(toFile).filter((x): x is CommonsFile => !!x);
}

function toFile(p: Record<string, unknown>): CommonsFile | null {
  const ii = (p.imageinfo as Array<Record<string, unknown>> | undefined)?.[0];
  if (!ii) return null;
  const m = (ii.extmetadata ?? {}) as ExtMeta;
  const title = String(p.title);
  const licName = ev(m, "LicenseShortName");
  const licUrl = ev(m, "LicenseUrl");
  const norm = normalizeLicense(licName, licUrl);
  const attrReq = ev(m, "AttributionRequired");
  const categories = ((p.categories as Array<{ title: string }> | undefined) ?? []).map((c) => c.title.replace(/^Category:/, ""));
  const metaCats = ev(m, "Categories");
  if (metaCats) for (const c of metaCats.split("|")) if (c && !categories.includes(c)) categories.push(c);
  const description = ev(m, "ImageDescription");
  const artist = ev(m, "Artist");
  const credit = ev(m, "Credit");
  const dto = ev(m, "DateTimeOriginal");
  const fields: Record<string, string> = {};
  for (const k of ["ObjectName", "ImageDescription", "DateTimeOriginal", "DateTime", "Artist", "Credit", "LicenseShortName", "LicenseUrl", "UsageTerms", "AttributionRequired", "Copyrighted", "Restrictions"]) {
    const v = ev(m, k);
    if (v) fields[k] = v.slice(0, 400);
  }
  return {
    pageId: Number(p.pageid),
    title,
    pageUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`,
    mediaUrl: String(ii.url),
    thumbUrl: (ii.thumburl as string | undefined) ?? null,
    mime: String(ii.mime ?? ""),
    width: Number(ii.width) || null,
    height: Number(ii.height) || null,
    description: description ? description.slice(0, 500) : null,
    creator: artist ? artist.replace(/\s*\(talk\)\s*$/i, "").slice(0, 160) : null,
    creditLine: credit ? credit.slice(0, 200) : null,
    uploader: (ii.user as string | undefined) ?? null,
    firstUploader: null,
    firstUploadAt: null,
    license: {
      code: norm.code,
      name: licName,
      version: norm.version,
      url: licUrl,
      attributionRequired: attrReq == null ? null : attrReq.toLowerCase() === "true",
      terms: ev(m, "UsageTerms"),
    },
    // DateTimeOriginal is the creator's stated capture date (precision preserved).
    captureAt: dto ? parseSourceTime(extractDate(dto), "Commons file page: Date (DateTimeOriginal)") : parseSourceTime(null, "Commons file page: capture date"),
    postedAt: parseSourceTime((ii.timestamp as string | undefined) ?? null, "Commons upload timestamp (latest version)"),
    categories,
    syntheticDisclosure: detectExplicitSynthetic(categories.join(" | "), description, title),
    restrictions: ev(m, "Restrictions"),
    fields,
  };
}

function extractDate(s: string): string {
  const m = /(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?)|(\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2})|(\d{4}-\d{2})|\b(\d{4})\b/.exec(s);
  return m ? (m[1] ?? m[2] ?? m[3] ?? m[4]) : s;
}

/** First upload (uploader + time) — the earliest appearance on Commons. */
export async function uploadHistory(title: string): Promise<{ firstUploader: string | null; firstUploadAt: string | null; versions: number }> {
  const data = (await call({ action: "query", titles: title, prop: "imageinfo", iiprop: "user|timestamp", iilimit: "50" })) as {
    query?: { pages?: Array<{ imageinfo?: Array<{ user: string; timestamp: string }> }> };
  };
  const infos = data.query?.pages?.[0]?.imageinfo ?? [];
  const first = infos[infos.length - 1];
  return { firstUploader: first?.user ?? null, firstUploadAt: first?.timestamp ?? null, versions: infos.length };
}

/** One file page by title ("File:…"), with the same metadata as search results. */
export async function commonsFile(title: string): Promise<CommonsFile | null> {
  const data = (await call({
    action: "query",
    titles: title,
    prop: "imageinfo|categories",
    iiprop: "url|extmetadata|user|timestamp|mime|size",
    iiurlwidth: "640",
    cllimit: "max",
    clshow: "!hidden",
  })) as { query?: { pages?: Array<Record<string, unknown>> } };
  const p = data.query?.pages?.[0];
  return p && !p.missing ? toFile(p) : null;
}
