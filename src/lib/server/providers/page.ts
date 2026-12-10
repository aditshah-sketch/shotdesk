import "server-only";
import { safeFetch } from "../net";
import { socialPlatform } from "@/lib/domain/rights";
import { stripHtml } from "@/lib/domain/text";

// Inspect an originating page: publication time, publisher, author, lead image,
// image credit/caption, licence links and copyright notices. Social URLs are
// refused before any network activity (link-only policy).

export interface PageInspection {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  error: string | null;
  title: string | null;
  siteName: string | null;
  publishedAt: string | null;
  modifiedAt: string | null;
  author: string | null;
  language: string | null;
  leadImage: string | null;
  imageCredit: string | null;
  imageCaption: string | null;
  licenseUrl: string | null;
  licenseText: string | null;
  copyrightNotice: string | null;
  excerpt: string | null;
  canonical: string | null;
  fields: Record<string, string>;
}

function meta(html: string, keys: string[]): string | null {
  for (const k of keys) {
    const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${k.replace(/[:.]/g, "\\$&")}["'][^>]*>`, "i");
    const tag = re.exec(html)?.[0];
    if (tag) {
      const c = /content=["']([^"']*)["']/i.exec(tag)?.[1];
      if (c) return stripHtml(c);
    }
  }
  return null;
}

function jsonLd(html: string): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const v = JSON.parse(m[1].trim());
      const arr = Array.isArray(v) ? v : v["@graph"] ? v["@graph"] : [v];
      for (const x of arr) if (x && typeof x === "object") out.push(x as Record<string, unknown>);
    } catch {
      /* malformed JSON-LD is ignored */
    }
  }
  return out;
}

function str(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return str(v[0]);
  if (typeof v === "object") return str((v as Record<string, unknown>).name ?? (v as Record<string, unknown>).url ?? null);
  return String(v);
}

export async function inspectPage(url: string): Promise<PageInspection> {
  const empty: PageInspection = {
    ok: false, status: null, finalUrl: url, error: null, title: null, siteName: null, publishedAt: null, modifiedAt: null, author: null, language: null,
    leadImage: null, imageCredit: null, imageCaption: null, licenseUrl: null, licenseText: null, copyrightNotice: null, excerpt: null, canonical: null, fields: {},
  };
  if (socialPlatform(url)) return { ...empty, error: "Social URL: not fetched (link-only policy)" };
  let res;
  try {
    res = await safeFetch(url, { timeoutMs: 12_000, maxBytes: 1_500_000, headers: { accept: "text/html,application/xhtml+xml" } });
  } catch (e) {
    return { ...empty, error: (e as Error).name === "TimeoutError" ? "Page timed out" : (e as Error).message };
  }
  if (res.status >= 400) return { ...empty, status: res.status, finalUrl: res.url, error: `HTTP ${res.status}` };
  if (socialPlatform(res.url)) return { ...empty, error: "Redirected to a social URL: not inspected (link-only policy)" };
  const html = res.body;
  const ld = jsonLd(html);
  const article = ld.find((x) => /Article|NewsArticle|ReportageNewsArticle|BlogPosting|WebPage|GovernmentPermit/i.test(String(x["@type"] ?? ""))) ?? ld[0] ?? {};
  const ldImage = (article.image ?? null) as Record<string, unknown> | string | null;
  const ldImgObj = typeof ldImage === "object" && ldImage && !Array.isArray(ldImage) ? ldImage : Array.isArray(ldImage) && typeof ldImage[0] === "object" ? (ldImage[0] as Record<string, unknown>) : null;

  const figcaption = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i.exec(html)?.[1];
  const creditEl = /<[^>]+class=["'][^"']*(?:credit|byline-photo|photo-credit|image-credit|caption-credit)[^"']*["'][^>]*>([\s\S]{0,300}?)<\/[a-z]+>/i.exec(html)?.[1];
  const licenseLink = /<a[^>]+rel=["']license["'][^>]*href=["']([^"']+)["']/i.exec(html)?.[1] ?? /<link[^>]+rel=["']license["'][^>]*href=["']([^"']+)["']/i.exec(html)?.[1] ?? null;
  const ccLink = /https?:\/\/creativecommons\.org\/(?:licenses|publicdomain)\/[a-z0-9\-./]+/i.exec(html)?.[0] ?? null;
  const text = stripHtml(html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " "));
  const copyright = /(©|&copy;|Copyright)\s*[^.<]{0,120}/i.exec(text)?.[0] ?? null;
  const openLicenceText = /(Government Open Data Licen[cs]e[^.]{0,60}|公共データ利用規約[^。]{0,40}|政府標準利用規約[^。]{0,40}|Creative Commons [A-Za-z\- ]{0,40}\d\.\d|CC BY(?:-SA|-NC|-ND)*\s?\d\.\d|Open Government Licence[^.]{0,30})/i.exec(text)?.[0] ?? null;
  const paras = [...html.matchAll(/<p[\s>][\s\S]*?<\/p>/gi)].map((m) => stripHtml(m[0])).filter((p) => p.length > 60);

  const fields: Record<string, string> = {};
  const put = (k: string, v: string | null) => {
    if (v) fields[k] = v.slice(0, 300);
  };
  const publishedAt = meta(html, ["article:published_time", "og:article:published_time", "datePublished", "pubdate", "publish-date", "date", "dc.date"]) ?? str(article.datePublished);
  const modifiedAt = meta(html, ["article:modified_time", "og:updated_time", "dateModified"]) ?? str(article.dateModified);
  const author = str(article.author) ?? meta(html, ["author", "article:author", "dc.creator"]);
  const siteName = meta(html, ["og:site_name", "application-name"]) ?? str(article.publisher);
  const leadImage = meta(html, ["og:image", "og:image:url", "twitter:image"]) ?? (typeof ldImage === "string" ? ldImage : str(ldImgObj?.url ?? null));
  const imageCredit = str(ldImgObj?.creditText ?? ldImgObj?.copyrightHolder ?? ldImgObj?.author ?? null) ?? (creditEl ? stripHtml(creditEl) : null);
  put("article:published_time", publishedAt);
  put("article:modified_time", modifiedAt);
  put("author", author);
  put("og:site_name", siteName);
  put("og:image", leadImage);
  put("image credit", imageCredit);
  put("figcaption", figcaption ? stripHtml(figcaption) : null);
  put("licence link", licenseLink ?? ccLink);
  put("licence text", openLicenceText);
  put("copyright notice", copyright);

  return {
    ok: true,
    status: res.status,
    finalUrl: res.url,
    error: null,
    title: meta(html, ["og:title", "twitter:title"]) ?? stripHtml(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "") ?? null,
    siteName,
    publishedAt,
    modifiedAt,
    author,
    language: /<html[^>]+lang=["']([^"']+)["']/i.exec(html)?.[1] ?? meta(html, ["og:locale"]),
    leadImage: leadImage ? new URL(leadImage, res.url).toString() : null,
    imageCredit,
    imageCaption: figcaption ? stripHtml(figcaption).slice(0, 300) : null,
    licenseUrl: licenseLink ?? ccLink,
    licenseText: openLicenceText,
    copyrightNotice: copyright,
    excerpt: paras.slice(0, 2).join(" ").slice(0, 600) || meta(html, ["og:description", "description"]),
    canonical: /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i.exec(html)?.[1] ?? null,
    fields,
  };
}
