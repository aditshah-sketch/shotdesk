import "server-only";
import { audit, get, insert, list, newId, update } from "../db";
import { config } from "../config";
import { searchCommons, uploadHistory, type CommonsFile } from "../providers/commons";
import { searchOpenverse } from "../providers/openverse";
import { relativeDateToIso, SearchProviderError, webSearch, type WebLead } from "../providers/websearch";
import { inspectPage } from "../providers/page";
import { bingNews, googleNews, jinaRead, tavilyNews } from "../providers/news";
import { readImage, toAssessment } from "./vision";
import { decideStory } from "./decide";
import { assignSourceFamilies } from "@/lib/domain/sources";
import { detectAgency, detectAllRightsReserved, detectExplicitSynthetic, hostOf, isOfficialHost, looksLikeNewsPublisher, normalizeLicense, socialPlatform } from "@/lib/domain/rights";
import { parseSourceTime, UNKNOWN_TIME, relationToIncidentDate, dateOf } from "@/lib/domain/time";
import type { Asset, Incident, Lane, ProviderRun, ProviderState, SourceEvidence } from "@/lib/domain/types";
import { getStory, type SearchRunData, type StoryData } from "./store";

// Two searches per incident: incident visuals (first-party coverage of the
// event) and context visuals (the exact place/object). Every provider call is
// recorded with its state so the UI can distinguish zero results, partial
// coverage, outages and cached results. Fixture data never enters a live run.

const CACHE_TTL_MS = 30 * 60_000;

function cacheGet<T>(key: string): { value: T; at: string } | null {
  const row = get<{ value: T }>("search_cache", key);
  if (!row) return null;
  if (Date.now() - Date.parse(row.updatedAt) > CACHE_TTL_MS) return null;
  return { value: row.data.value, at: row.updatedAt };
}
function cachePut<T>(key: string, value: T) {
  const id = key;
  if (get("search_cache", id)) update("search_cache", id, { value }, { mode: "live" });
  else insert("search_cache", id, { value }, { mode: "live" });
}

function record(runId: string, storyId: string, pr: Omit<ProviderRun, "id" | "searchRunId" | "checkedAt">): ProviderRun {
  const id = newId("pr");
  const row: ProviderRun = { ...pr, id, searchRunId: runId, checkedAt: new Date().toISOString() };
  insert("provider_runs", id, row, { story_id: storyId, parent_id: runId, status: pr.state });
  return row;
}

async function timed<T>(fn: () => Promise<T>): Promise<{ ok: true; value: T; ms: number } | { ok: false; error: Error; ms: number }> {
  const t = Date.now();
  try {
    return { ok: true, value: await fn(), ms: Date.now() - t };
  } catch (e) {
    return { ok: false, error: e as Error, ms: Date.now() - t };
  }
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

export function startSearchRun(storyId: string): string {
  const story = getStory(storyId);
  if (!story) throw new Error("Story not found");
  if (story.data.mode === "fixture") throw new Error("Fixture stories cannot run live searches. Create a live story to search the web.");
  const running = list<SearchRunData>("search_runs", { story_id: storyId }).find((r) => r.data.state === "running" && Date.now() - Date.parse(r.data.startedAt) < 5 * 60_000);
  if (running) return running.id;
  const runId = newId("run");
  insert<SearchRunData>(
    "search_runs",
    runId,
    { mode: "live", state: "running", startedAt: new Date().toISOString(), finishedAt: null, revisionId: story.data.currentRevisionId, stage: "Planning searches", summary: null, counts: { candidates: 0, cleared: 0, review: 0, rejected: 0, linkOnly: 0 } },
    { story_id: storyId, status: "running", mode: "live" },
  );
  update<StoryData>("stories", storyId, { ...story.data, lastSearchRunId: runId });
  return runId;
}

function setStage(runId: string, stage: string) {
  const r = get<SearchRunData>("search_runs", runId);
  if (r) update<SearchRunData>("search_runs", runId, { ...r.data, stage });
}

export async function executeSearchRun(storyId: string, runId: string): Promise<void> {
  try {
    await runSearch(storyId, runId);
  } catch (e) {
    const r = get<SearchRunData>("search_runs", runId);
    if (r) update<SearchRunData>("search_runs", runId, { ...r.data, state: "failed", finishedAt: new Date().toISOString(), stage: "Failed", summary: `Search failed: ${(e as Error).message}` }, { status: "failed" });
    audit(storyId, "search.failed", { runId, error: (e as Error).message });
  }
}

async function runSearch(storyId: string, runId: string) {
  const live = !config.liveDisabled();
  const incs = list<Incident>("incidents", { story_id: storyId });
  const sb = config.scrapingbee();
  let paidBudget = sb.maxSearches;
  const commonsFiles: Array<{ f: CommonsFile; lane: Lane; incidentId: string; q: string }> = [];
  const webLeads: Array<{ lead: WebLead; incidentId: string; q: string; lang: string }> = [];
  const ovItems: Array<{ item: Awaited<ReturnType<typeof searchOpenverse>>[number]; incidentId: string; q: string }> = [];

  for (const incDoc of incs) {
    const inc = incDoc.data;
    const iq = inc.searchPlan.incident.slice(0, 4);
    const cq = inc.searchPlan.context.slice(0, 3);
    if (!iq.length && !cq.length) {
      record(runId, storyId, { provider: "planner", lane: "incident", query: "—", language: "—", state: "zero-results", resultCount: 0, error: "No searchable place or subject was identified in the script.", elapsedMs: 0 });
      continue;
    }

    // ── Incident lane: free, keyless news feeds first ─────────────────────
    // Google News RSS and Bing News RSS give dated headlines from the last 48h.
    // Tavily (optional key) and the paid Google search are used only when the
    // free feeds come back thin, so the paid budget is spent deliberately.
    setStage(runId, "Searching news feeds for first-party coverage");
    const ordered = [...iq].sort((a, b) => Number(inc.sourceLanguages[0] === b.lang) - Number(inc.sourceLanguages[0] === a.lang));
    const cc = inc.location.countryCode ?? null;
    const feeds: Array<{ name: string; key: string; run: (q: string, lang: string) => Promise<WebLead[]> }> = [
      { name: "google-news-rss", key: "gn", run: (q, lang) => googleNews(q, lang, cc) },
      { name: "bing-news-rss", key: "bn", run: (q, lang) => bingNews(q, lang, cc) },
    ];
    async function leadQuery(p: { name: string; key: string; run: (q: string, lang: string) => Promise<WebLead[]> }, q: { q: string; lang: string }): Promise<number> {
      if (!live) {
        record(runId, storyId, { provider: p.name, lane: "incident", query: q.q, language: q.lang, state: "unavailable", resultCount: 0, error: "Live providers disabled", elapsedMs: 0 });
        return 0;
      }
      const key = `web:${p.key}:${q.lang}:${q.q}`;
      const cached = cacheGet<WebLead[]>(key);
      if (cached) {
        record(runId, storyId, { provider: p.name, lane: "incident", query: q.q, language: q.lang, state: "cache", resultCount: cached.value.length, error: `Cached result from ${cached.at}`, elapsedMs: 0 });
        cached.value.forEach((lead) => webLeads.push({ lead, incidentId: inc.id, q: q.q, lang: q.lang }));
        return cached.value.length;
      }
      const r = await timed(() => p.run(q.q, q.lang));
      if (r.ok) {
        cachePut(key, r.value);
        record(runId, storyId, { provider: p.name, lane: "incident", query: q.q, language: q.lang, state: r.value.length ? "ok" : "zero-results", resultCount: r.value.length, error: null, elapsedMs: r.ms });
        r.value.forEach((lead) => webLeads.push({ lead, incidentId: inc.id, q: q.q, lang: q.lang }));
        return r.value.length;
      }
      const state: ProviderState = r.error instanceof SearchProviderError ? r.error.state : "error";
      record(runId, storyId, { provider: p.name, lane: "incident", query: q.q, language: q.lang, state, resultCount: 0, error: r.error.message, elapsedMs: r.ms });
      return 0;
    }
    let found = 0;
    for (const q of ordered.slice(0, 3)) for (const f of feeds) found += await leadQuery(f, q);
    const THIN = 4;
    const tavilyKey = config.tavily();
    if (found < THIN && tavilyKey) for (const q of ordered.slice(0, 2)) found += await leadQuery({ name: "tavily", key: "tv", run: (qq) => tavilyNews(qq, tavilyKey) }, q);

    // Paid Google search (ScrapingBee): only when the free lanes are thin.
    for (const q of found >= THIN ? [] : ordered.slice(0, 3)) {
      const key = `web:news:${q.lang}:${q.q}`;
      if (!live) {
        record(runId, storyId, { provider: "web-search (Google via ScrapingBee)", lane: "incident", query: q.q, language: q.lang, state: "unavailable", resultCount: 0, error: "Live providers disabled", elapsedMs: 0 });
        continue;
      }
      if (!sb.apiKey) {
        record(runId, storyId, { provider: "web-search (Google via ScrapingBee)", lane: "incident", query: q.q, language: q.lang, state: "not-configured", resultCount: 0, error: "SCRAPINGBEE_API_KEY not set", elapsedMs: 0 });
        continue;
      }
      const cached = cacheGet<WebLead[]>(key);
      if (cached) {
        record(runId, storyId, { provider: "web-search (Google via ScrapingBee)", lane: "incident", query: q.q, language: q.lang, state: "cache", resultCount: cached.value.length, error: `Cached result from ${cached.at}`, elapsedMs: 0 });
        cached.value.forEach((lead) => webLeads.push({ lead, incidentId: inc.id, q: q.q, lang: q.lang }));
        continue;
      }
      if (paidBudget <= 0) {
        record(runId, storyId, { provider: "web-search (Google via ScrapingBee)", lane: "incident", query: q.q, language: q.lang, state: "budget-exhausted", resultCount: 0, error: `Per-run cap of ${sb.maxSearches} paid searches reached`, elapsedMs: 0 });
        continue;
      }
      paidBudget--;
      const r = await timed(() => webSearch(q.q, q.lang, "news", inc.location.countryCode));
      if (r.ok) {
        cachePut(key, r.value);
        record(runId, storyId, { provider: "web-search (Google via ScrapingBee)", lane: "incident", query: q.q, language: q.lang, state: r.value.length ? "ok" : "zero-results", resultCount: r.value.length, error: null, elapsedMs: r.ms });
        r.value.forEach((lead) => webLeads.push({ lead, incidentId: inc.id, q: q.q, lang: q.lang }));
        found += r.value.length;
      } else {
        const state: ProviderState = r.error instanceof SearchProviderError ? r.error.state : "error";
        record(runId, storyId, { provider: "web-search (Google via ScrapingBee)", lane: "incident", query: q.q, language: q.lang, state, resultCount: 0, error: r.error.message, elapsedMs: r.ms });
      }
    }

    // ── Incident lane: Commons (same-day uploads are rare but possible) ─────
    setStage(runId, "Searching Wikimedia Commons");
    for (const q of iq.slice(0, 1)) await commonsQuery(q.q, q.lang, "incident");
    // ── Context lane: Commons + Openverse for the exact place/object ────────
    // Archive search is literal: a precise query ("… main gate") often has no
    // files. When it answers zero, retry with broader wording (each attempt is
    // recorded as its own provider row, so the editor sees what was tried).
    const placeTerms = [inc.location.name, inc.location.admin, ...inc.location.localNames].filter((x): x is string => !!x && x.trim().length > 1);
    const tried = new Set<string>();
    for (const q of cq) {
      tried.add(q.q.toLowerCase());
      let n = await commonsQuery(q.q, q.lang, "context");
      for (const b of broaden(q.q, q.subject, placeTerms)) {
        if (n !== 0) break;
        if (tried.has(b.toLowerCase())) continue;
        tried.add(b.toLowerCase());
        n = await commonsQuery(b, q.lang, "context");
      }
    }
    for (const q of cq.slice(0, 1)) {
      if (!live) break;
      let n = await openverseQuery(q.q, q.lang);
      for (const b of broaden(q.q, q.subject, placeTerms)) {
        if (n !== 0) break;
        n = await openverseQuery(b, q.lang);
      }
    }

    async function openverseQuery(q: string, lang: string): Promise<number | null> {
      const r = await timed(() => searchOpenverse(q, 5));
      if (r.ok) {
        record(runId, storyId, { provider: "openverse", lane: "context", query: q, language: lang, state: r.value.length ? "ok" : "zero-results", resultCount: r.value.length, error: null, elapsedMs: r.ms });
        r.value.forEach((item) => ovItems.push({ item, incidentId: inc.id, q }));
        return r.value.length;
      }
      record(runId, storyId, { provider: "openverse", lane: "context", query: q, language: lang, state: r.error.name === "TimeoutError" ? "timeout" : "error", resultCount: 0, error: r.error.message, elapsedMs: r.ms });
      return null;
    }

    async function commonsQuery(q: string, lang: string, lane: Lane): Promise<number | null> {
      if (!live) {
        record(runId, storyId, { provider: "wikimedia-commons", lane, query: q, language: lang, state: "unavailable", resultCount: 0, error: "Live providers disabled", elapsedMs: 0 });
        return null;
      }
      const r = await timed(() => searchCommons(q, lane === "context" ? 6 : 4));
      if (r.ok) {
        record(runId, storyId, { provider: "wikimedia-commons", lane, query: q, language: lang, state: r.value.length ? "ok" : "zero-results", resultCount: r.value.length, error: null, elapsedMs: r.ms });
        r.value.forEach((f) => commonsFiles.push({ f, lane, incidentId: inc.id, q }));
        return r.value.length;
      }
      record(runId, storyId, { provider: "wikimedia-commons", lane, query: q, language: lang, state: r.error.name === "TimeoutError" ? "timeout" : "error", resultCount: 0, error: r.error.message, elapsedMs: r.ms });
      return null;
    }
  }

  // ── Inspect originating pages (leads are not evidence until opened) ──────
  setStage(runId, "Opening originating pages");
  const seen = new Set<string>();
  const leads = webLeads.filter((l) => (seen.has(l.lead.url) ? false : (seen.add(l.lead.url), true)));
  const social = leads.filter((l) => socialPlatform(l.lead.url));
  const headlines = leads.filter((l) => l.lead.openable === false && !socialPlatform(l.lead.url));
  const openable = leads.filter((l) => l.lead.openable !== false && !socialPlatform(l.lead.url));
  // Newest first, one page per publisher where possible, so eight inspections cover more outlets.
  openable.sort((x, y) => Date.parse(y.lead.publishedAt ?? "") - Date.parse(x.lead.publishedAt ?? "") || 0);
  const byHost = new Set<string>();
  const firstPass = openable.filter((l) => (byHost.has(hostOf(l.lead.url) ?? l.lead.url) ? false : (byHost.add(hostOf(l.lead.url) ?? l.lead.url), true)));
  const toInspect = [...firstPass, ...openable.filter((l) => !firstPass.includes(l))].slice(0, 8);
  const jinaKey = config.jina() || null;
  const inspections = await pool(toInspect, 3, async (l) => {
    const r = await timed(() => inspectPage(l.lead.url));
    // ShotDesk's own reader failed (blocked or script-rendered page): read the
    // text through Jina Reader for title and date only. No image is taken from it.
    if (live && (!r.ok || !r.value.ok)) {
      const j = await timed(() => jinaRead(l.lead.url, jinaKey));
      if (j.ok) return { l, r, jina: j.value };
    }
    return { l, r, jina: null };
  });
  const evidenceRows: SourceEvidence[] = [];
  const assetsOut: Asset[] = [];
  const retrievedAt = new Date().toISOString();

  for (const { l, r, jina } of inspections) {
    const inc = incs.find((i) => i.id === l.incidentId)!.data;
    const page = r.ok ? r.value : null;
    const eid = newId("ev");
    const published = page?.publishedAt ? parseSourceTime(page.publishedAt, `Page metadata (article:published_time) on ${hostOf(l.lead.url)}`, inc.location.timezone) : l.lead.publishedAt ? parseSourceTime(l.lead.publishedAt, `News feed publication time (${l.lead.via ?? "feed"})`, inc.location.timezone) : jina?.publishedTime ? parseSourceTime(jina.publishedTime, "Publication time read via Jina Reader", inc.location.timezone) : relativeDateToIso(l.lead.dateText) ? { ...parseSourceTime(relativeDateToIso(l.lead.dateText), `Search engine relative date “${l.lead.dateText}” (approximate)`), precision: "day" as const } : UNKNOWN_TIME("Publication time not found");
    const ev: SourceEvidence = {
      id: eid,
      storyId,
      searchRunId: runId,
      mode: "live",
      url: page?.finalUrl ?? l.lead.url,
      publisher: page?.siteName ?? l.lead.source ?? hostOf(l.lead.url),
      sourceFamily: "",
      kind: isOfficialHost(l.lead.url) ? "official" : "article",
      language: page?.language ?? l.lang,
      title: page?.title ?? l.lead.title,
      excerpt: (page?.excerpt ?? l.lead.snippet ?? "").slice(0, 400) || null,
      publishedAt: published,
      retrievedAt,
      fields: page ? page.fields : { note: r.ok ? "" : `Page could not be opened: ${(r as { error: Error }).error?.message ?? page}` },
    };
    if (page && !page.ok) ev.fields = { note: `Page could not be opened: ${page.error}` };
    if (jina) {
      ev.title = jina.title ?? ev.title;
      ev.excerpt = jina.description ?? ev.excerpt;
      ev.fields = { ...ev.fields, reader: "Text read via Jina Reader (no image taken)" };
    }
    if (l.lead.via) ev.fields = { ...ev.fields, "found via": l.lead.via };
    evidenceRows.push(ev);
    // Lead image of the page as a candidate incident visual (never fetched unless rights clear).
    if (page?.ok && page.leadImage) {
      const credit = [page.imageCredit, page.imageCaption].filter(Boolean).join(" — ") || null;
      const agency = detectAgency(page.imageCredit, page.imageCaption, page.copyrightNotice);
      const lic = normalizeLicense(page.licenseText ?? null, page.licenseUrl);
      const news = looksLikeNewsPublisher(page.finalUrl, page.siteName);
      const official = isOfficialHost(page.finalUrl);
      const a: Asset = {
        id: newId("ast"),
        storyId,
        incidentId: inc.id,
        searchRunId: runId,
        mode: "live",
        provider: "web-page",
        lane: "incident",
        kind: "image",
        sourceUrl: page.finalUrl,
        mediaUrl: page.leadImage,
        previewUrl: null,
        title: page.title ?? l.lead.title,
        description: page.imageCaption,
        visibleContent: null,
        viewerImpression: null,
        creator: page.imageCredit,
        uploader: null,
        rightsHolder: official ? page.siteName ?? hostOf(page.finalUrl) : news ? page.siteName ?? hostOf(page.finalUrl) : null,
        publisher: page.siteName ?? hostOf(page.finalUrl),
        sourceFamily: null,
        license: { code: lic.code === "custom" ? null : lic.code, name: page.licenseText, version: lic.version, url: page.licenseUrl, attributionRequired: null, terms: page.copyrightNotice },
        postedAt: published,
        captureAt: UNKNOWN_TIME("Capture time not stated on the page"),
        earliestSeen: published.value ? { url: page.finalUrl, time: published, note: "Publication on this page (only source checked for this image)" } : null,
        retrievedAt,
        originalLanguage: page.language,
        categories: [],
        flags: {
          agencyCredit: agency,
          otherChannel: news && !agency ? `${page.siteName ?? hostOf(page.finalUrl)}` : null,
          allRightsReserved: detectAllRightsReserved(page.copyrightNotice) && !official,
          synthetic: detectExplicitSynthetic(page.imageCaption, page.imageCredit) ? "explicit" : null,
          syntheticNote: detectExplicitSynthetic(page.imageCaption, page.imageCredit),
          noPreviewReason: "Preview withheld until rights clear",
        },
        excerpt: credit,
        evidenceIds: [eid],
        matchedQuery: l.q,
      };
      assetsOut.push(a);
    }
  }
  for (const l of headlines) {
    const inc = incs.find((i) => i.id === l.incidentId)!.data;
    const eid = newId("ev");
    evidenceRows.push({
      id: eid, storyId, searchRunId: runId, mode: "live", url: l.lead.url, publisher: l.lead.source ?? l.lead.domain ?? hostOf(l.lead.url), sourceFamily: "", kind: "article", language: l.lang,
      title: l.lead.title, excerpt: l.lead.snippet,
      publishedAt: l.lead.publishedAt ? parseSourceTime(l.lead.publishedAt, `News feed publication time (${l.lead.via ?? "feed"})`, inc.location.timezone) : UNKNOWN_TIME("Not stated in the feed"),
      retrievedAt, fields: { note: "Dated headline from a news feed. The article was not opened, so no picture is taken from it.", ...(l.lead.domain ? { publisher: l.lead.domain } : {}), "found via": l.lead.via ?? "feed" },
    });
  }
  for (const l of social) {
    const inc = incs.find((i) => i.id === l.incidentId)!.data;
    const eid = newId("ev");
    evidenceRows.push({ id: eid, storyId, searchRunId: runId, mode: "live", url: l.lead.url, publisher: socialPlatform(l.lead.url), sourceFamily: "", kind: "social", language: l.lang, title: l.lead.title, excerpt: l.lead.snippet, publishedAt: relativeDateToIso(l.lead.dateText) ? parseSourceTime(relativeDateToIso(l.lead.dateText), "Search engine relative date (approximate)") : UNKNOWN_TIME("Not fetched (social link-only)"), retrievedAt, fields: { note: "Social post: not fetched, embedded or thumbnailed" } });
    assetsOut.push({
      id: newId("ast"), storyId, incidentId: inc.id, searchRunId: runId, mode: "live", provider: "social-reference", lane: "incident", kind: "social-link", sourceUrl: l.lead.url, mediaUrl: null, previewUrl: null,
      title: l.lead.title, description: null, visibleContent: null, viewerImpression: null, creator: l.lead.source, uploader: null, rightsHolder: null, publisher: socialPlatform(l.lead.url), sourceFamily: null,
      license: { code: null, name: null, version: null, url: null, attributionRequired: null, terms: null }, postedAt: UNKNOWN_TIME("Not fetched"), captureAt: UNKNOWN_TIME("Not fetched"), earliestSeen: null, retrievedAt, originalLanguage: l.lang, categories: [],
      flags: { socialPlatform: socialPlatform(l.lead.url), noPreviewReason: "Social media: link only" }, excerpt: null, evidenceIds: [eid], matchedQuery: l.q,
    });
  }

  // Source families
  const fam = assignSourceFamilies(evidenceRows.map((e) => ({ id: e.id, url: e.url, publisher: e.publisher, title: e.title, excerpt: e.excerpt })));
  for (const e of evidenceRows) {
    e.sourceFamily = fam.get(e.id) ?? `pub:${hostOf(e.url)}`;
    insert("source_evidence", e.id, e, { story_id: storyId, parent_id: runId, key: e.sourceFamily, mode: "live" });
  }

  // ── Commons files → assets (inspect file page, upload history) ───────────
  setStage(runId, "Inspecting Commons file pages and upload history");
  const uniq = new Map<string, (typeof commonsFiles)[number]>();
  for (const c of commonsFiles) if (!uniq.has(c.f.title) || (uniq.get(c.f.title)!.lane === "incident" && c.lane === "context")) uniq.set(c.f.title, c);
  const commonsList = [...uniq.values()].slice(0, 14);
  const histories = await pool(commonsList.slice(0, 8), 3, async (c) => ({ title: c.f.title, h: await timed(() => uploadHistory(c.f.title)) }));
  for (const c of commonsList) {
    const inc = incs.find((i) => i.id === c.incidentId)!.data;
    const h = histories.find((x) => x.title === c.f.title)?.h;
    const first = h && h.ok ? h.value : null;
    const eid = newId("ev");
    const fields = { ...c.f.fields, uploader: c.f.uploader ?? "", ...(first ? { "first upload": `${first.firstUploadAt} by ${first.firstUploader} (${first.versions} version${first.versions === 1 ? "" : "s"})` } : {}) };
    insert<SourceEvidence>("source_evidence", eid, { id: eid, storyId, searchRunId: runId, mode: "live", url: c.f.pageUrl, publisher: "Wikimedia Commons", sourceFamily: `commons:${c.f.pageId}`, kind: "commons-file", language: null, title: c.f.title, excerpt: c.f.description, publishedAt: c.f.postedAt, retrievedAt, fields }, { story_id: storyId, parent_id: runId, key: `commons:${c.f.pageId}`, mode: "live" });
    const firstUpload = first?.firstUploadAt ? parseSourceTime(first.firstUploadAt, `First upload to Commons by ${first.firstUploader}`, null) : null;
    const watermarkCat = c.f.categories.find((x) => /watermark/i.test(x)) ?? null;
    const a: Asset = {
      id: newId("ast"), storyId, incidentId: inc.id, searchRunId: runId, mode: "live", provider: "wikimedia-commons", lane: c.lane, kind: "image",
      sourceUrl: c.f.pageUrl, mediaUrl: c.f.mediaUrl, previewUrl: c.f.thumbUrl, title: c.f.title, description: c.f.description, visibleContent: null, viewerImpression: null,
      creator: c.f.creator, uploader: first?.firstUploader ?? c.f.uploader, rightsHolder: c.f.creator, publisher: "Wikimedia Commons", sourceFamily: `commons:${c.f.pageId}`,
      license: c.f.license, postedAt: firstUpload ?? c.f.postedAt, captureAt: c.f.captureAt,
      earliestSeen: firstUpload ? { url: c.f.pageUrl, time: firstUpload, note: "First upload to Wikimedia Commons (earliest appearance among sources checked)" } : null,
      retrievedAt, originalLanguage: null, categories: c.f.categories.slice(0, 30),
      flags: { synthetic: c.f.syntheticDisclosure ? "explicit" : null, syntheticNote: c.f.syntheticDisclosure, watermark: watermarkCat ? `Commons category “${watermarkCat}”` : null, ownershipConflict: c.f.creditLine && detectAgency(c.f.creditLine) && !detectAgency(c.f.creator) ? `Credit line mentions ${detectAgency(c.f.creditLine)} while the licence names ${c.f.creator}` : null, agencyCredit: detectAgency(c.f.creditLine, c.f.creator) },
      excerpt: c.f.creditLine, evidenceIds: [eid], matchedQuery: c.q,
    };
    // An "incident" Commons hit that predates the incident is really context at best.
    const incDate = dateOf(inc.eventTime);
    if (a.lane === "incident" && relationToIncidentDate(a.captureAt.value ? a.captureAt : a.postedAt, incDate, inc.location.timezone) === "before") a.lane = "context";
    assetsOut.push(a);
  }
  for (const o of ovItems) {
    const eid = newId("ev");
    insert<SourceEvidence>("source_evidence", eid, { id: eid, storyId, searchRunId: runId, mode: "live", url: o.item.landingUrl, publisher: o.item.source, sourceFamily: `openverse:${o.item.source}:${o.item.id}`, kind: "openverse", language: null, title: o.item.title, excerpt: o.item.tags.join(", "), publishedAt: UNKNOWN_TIME("Openverse provides no date"), retrievedAt, fields: { licence: `${o.item.license.name} ${o.item.license.url ?? ""}`, creator: o.item.creator ?? "" } }, { story_id: storyId, parent_id: runId, key: o.item.source, mode: "live" });
    assetsOut.push({
      id: newId("ast"), storyId, incidentId: o.incidentId, searchRunId: runId, mode: "live", provider: "openverse", lane: "context", kind: "image", sourceUrl: o.item.landingUrl, mediaUrl: o.item.mediaUrl, previewUrl: o.item.thumbUrl,
      title: o.item.title, description: o.item.tags.length ? `Tags: ${o.item.tags.join(", ")}` : null, visibleContent: null, viewerImpression: null, creator: o.item.creator, uploader: o.item.creator, rightsHolder: o.item.creator, publisher: o.item.source, sourceFamily: `openverse:${o.item.source}`,
      license: o.item.license, postedAt: UNKNOWN_TIME("Openverse provides no upload date"), captureAt: UNKNOWN_TIME("Openverse provides no capture date"), earliestSeen: null, retrievedAt, originalLanguage: null, categories: o.item.tags,
      flags: {}, excerpt: null, evidenceIds: [eid], matchedQuery: o.q,
    });
  }

  // ── Visual reading of permitted previews (bounded) ───────────────────────
  setStage(runId, "Reading permitted previews");
  const readable = assetsOut.filter((a) => a.previewUrl && (a.provider === "wikimedia-commons" || a.provider === "openverse") && !a.flags.synthetic).slice(0, 6);
  await pool(readable, 2, async (a) => {
    const inc = incs.find((i) => i.id === a.incidentId)?.data;
    const r = await timed(() => readImage(a.previewUrl!, { subject: a.lane === "context" ? (a.matchedQuery ?? a.title) : inc?.label ?? a.title, place: inc?.location.name ?? null, metadataTitle: a.title }));
    if (r.ok && r.value) {
      a.visibleContent = r.value.visibleContent;
      a.viewerImpression = r.value.viewerImpression;
      if (r.value.watermarkOrLogo && /reuters|getty|afp|ap |shutterstock|alamy|istock|pti|ani|©/i.test(r.value.watermarkOrLogo)) a.flags.watermark = `Visible: ${r.value.watermarkOrLogo}`;
      if (r.value.explicitSyntheticDisclosure) {
        a.flags.synthetic = "explicit";
        a.flags.syntheticNote = `Visible disclosure: ${r.value.explicitSyntheticDisclosure}`;
      }
      (a as Asset & { vision?: unknown }).vision = toAssessment(r.value);
    }
  });

  for (const a of assetsOut) insert<Asset>("assets", a.id, a, { story_id: storyId, parent_id: runId, key: a.lane, mode: "live", status: a.provider });

  setStage(runId, "Deciding rights and pairings");
  decideStory(storyId);

  // ── Run state ───────────────────────────────────────────────────────────
  const prs = list<ProviderRun>("provider_runs", { parent_id: runId }).map((p) => p.data);
  const failed = prs.filter((p) => ["error", "timeout", "unavailable", "not-configured", "budget-exhausted"].includes(p.state));
  const okish = prs.filter((p) => ["ok", "zero-results", "cache"].includes(p.state));
  const rights = list<{ label: string }>("rights_decisions", { story_id: storyId });
  const counts = {
    candidates: assetsOut.length,
    cleared: rights.filter((r) => r.data.label === "green" || r.data.label === "blue").length,
    review: rights.filter((r) => r.data.label === "yellow").length,
    rejected: rights.filter((r) => r.data.label === "excluded" || r.data.label === "hold").length,
    linkOnly: rights.filter((r) => r.data.label === "link-only").length,
  };
  let state: SearchRunData["state"];
  let summary: string;
  if (!okish.length) {
    state = "failed";
    summary = "No provider completed. Results are unavailable — this is not the same as finding nothing.";
  } else if (failed.length) {
    state = "partial";
    summary = `Partial coverage: ${failed.length} of ${prs.length} provider calls failed or were skipped (${[...new Set(failed.map((f) => `${f.provider}: ${f.state}`))].join("; ")}).`;
  } else if (!assetsOut.length) {
    state = "completed-zero";
    summary = "Search completed with zero candidates across all providers.";
  } else if (!counts.cleared && !counts.review) {
    state = "no-clear";
    summary = `${assetsOut.length} candidates found; none cleared rights for use.`;
  } else {
    state = "completed";
    summary = `${assetsOut.length} candidates: ${counts.cleared} cleared, ${counts.review} need review, ${counts.rejected} rejected/held, ${counts.linkOnly} link-only.`;
  }
  const run = get<SearchRunData>("search_runs", runId)!;
  update<SearchRunData>("search_runs", runId, { ...run.data, state, finishedAt: new Date().toISOString(), stage: "Done", summary, counts }, { status: state });
  audit(storyId, "search.finished", { runId, state, counts });
}

const PART_WORDS = /\b(main|front|back|side|north|south|east|west|gate|gates|entrance|exit|door|doors|area|scene|outside|near|building|street|road)\b/gi;

/**
 * Broader versions of a context query, most specific first (max two). A
 * broadened query must still name the incident's place: dropping the place
 * returns pictures of somewhere else (another country's parliament, an
 * unrelated "gate"). Language-neutral: also drops a trailing word.
 */
export function broaden(q: string, subject: string | null | undefined, placeTerms: string[] = []): string[] {
  const out: string[] = [];
  const fold = (x: string) => x.toLowerCase();
  const namesPlace = (x: string) => !placeTerms.length || placeTerms.some((p) => fold(x).includes(fold(p)));
  const withPlace = (x: string) => (namesPlace(x) ? x : `${x} ${placeTerms[0]}`);
  const add = (x: string | null | undefined) => {
    const t0 = (x ?? "").replace(/\s+/g, " ").trim();
    if (!t0) return;
    const t = withPlace(t0).replace(/\s+/g, " ").trim();
    if (fold(t) !== fold(q) && !out.some((o) => fold(o) === fold(t))) out.push(t);
  };
  add(subject);
  add(q.replace(PART_WORDS, " "));
  const words = q.trim().split(/\s+/);
  if (words.length > 1) add(words.slice(0, -1).join(" "));
  return out.slice(0, 2);
}
