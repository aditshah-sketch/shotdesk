import "server-only";
import { config } from "../config";
import { apiFetch } from "../net";
import { commonsFile, uploadHistory } from "../providers/commons";
import { inspectPage } from "../providers/page";
import { decideRights } from "@/lib/domain/rights";
import { detectAgency, detectAllRightsReserved, detectExplicitSynthetic, hostOf, isOfficialHost, looksLikeNewsPublisher, normalizeLicense, socialPlatform } from "@/lib/domain/rights";
import { describeTime, detectOldPictureWording, parseSourceTime, relationToIncidentDate, UNKNOWN_TIME } from "@/lib/domain/time";
import type { Asset, RightsDecision } from "@/lib/domain/types";

// "Test a visual": run the rights, date/reuse and authenticity checks on one
// pasted link, outside any story. Nothing is downloaded or stored; the
// picture itself is only sent to an AI-image detector when one is configured.

export type CheckState = "pass" | "fail" | "unknown" | "not-checked";
export interface VisualCheck {
  url: string;
  found: { title: string | null; publisher: string | null; creator: string | null; caption: string | null; imageUrl: string | null; posted: string | null; captured: string | null; licence: string | null; via: string };
  rights: RightsDecision;
  checks: Array<{ key: string; name: string; state: CheckState; note: string }>;
  verdict: "rejected" | "needs-review" | "usable-context" | "usable";
  summary: string;
}

const COMMONS_FILE = /^https?:\/\/commons\.(?:m\.)?wikimedia\.org\/wiki\/(File(?::|%3A)[^?#]+)/i;
const UPLOAD = /^https?:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/?#]+)/i;

function blankAsset(url: string): Asset {
  return {
    id: "ast_check", storyId: "check", incidentId: null, searchRunId: null, mode: "live", provider: "web-page", lane: "incident", kind: "image",
    sourceUrl: url, mediaUrl: null, previewUrl: null, title: "", description: null, visibleContent: null, viewerImpression: null, creator: null, uploader: null, rightsHolder: null, publisher: null, sourceFamily: null,
    license: { code: null, name: null, version: null, url: null, attributionRequired: null, terms: null }, postedAt: UNKNOWN_TIME("Not found"), captureAt: UNKNOWN_TIME("Not found"), earliestSeen: null,
    retrievedAt: new Date().toISOString(), originalLanguage: null, categories: [], flags: {}, excerpt: null, evidenceIds: [], matchedQuery: null,
  };
}

async function fromCommons(title: string): Promise<Asset> {
  const f = await commonsFile(decodeURIComponent(title).replace(/_/g, " "));
  if (!f) throw new Error("That Commons file was not found.");
  const h = await uploadHistory(f.title).catch(() => null);
  const first = h?.firstUploadAt ? parseSourceTime(h.firstUploadAt, `First upload to Commons by ${h.firstUploader}`, null) : null;
  const wm = f.categories.find((c) => /watermark/i.test(c)) ?? null;
  return {
    ...blankAsset(f.pageUrl), provider: "wikimedia-commons", sourceUrl: f.pageUrl, mediaUrl: f.mediaUrl, previewUrl: f.thumbUrl, title: f.title, description: f.description, creator: f.creator, uploader: h?.firstUploader ?? f.uploader, rightsHolder: f.creator,
    publisher: "Wikimedia Commons", license: f.license, postedAt: first ?? f.postedAt, captureAt: f.captureAt, earliestSeen: first ? { url: f.pageUrl, time: first, note: "First upload to Wikimedia Commons" } : null, categories: f.categories.slice(0, 30),
    flags: { synthetic: f.syntheticDisclosure ? "explicit" : null, syntheticNote: f.syntheticDisclosure, watermark: wm ? `Commons category “${wm}”` : null, agencyCredit: detectAgency(f.creditLine, f.creator) },
    excerpt: f.creditLine,
  };
}

async function fromPage(url: string): Promise<Asset> {
  const page = await inspectPage(url);
  if (!page.ok) throw new Error(`The page could not be opened: ${page.error ?? `HTTP ${page.status}`}`);
  const official = isOfficialHost(page.finalUrl);
  const news = looksLikeNewsPublisher(page.finalUrl, page.siteName);
  const lic = normalizeLicense(page.licenseText ?? null, page.licenseUrl);
  const published = page.publishedAt ? parseSourceTime(page.publishedAt, `Page metadata on ${hostOf(page.finalUrl)}`, null) : UNKNOWN_TIME("Publication time not found on the page");
  const agency = detectAgency(page.imageCredit, page.imageCaption, page.copyrightNotice);
  return {
    ...blankAsset(page.finalUrl), mediaUrl: page.leadImage, title: page.title ?? hostOf(page.finalUrl) ?? url, description: page.imageCaption, creator: page.imageCredit,
    rightsHolder: official || news ? page.siteName ?? hostOf(page.finalUrl) : null, publisher: page.siteName ?? hostOf(page.finalUrl),
    license: { code: lic.code === "custom" ? null : lic.code, name: page.licenseText, version: lic.version, url: page.licenseUrl, attributionRequired: null, terms: page.copyrightNotice },
    postedAt: published, earliestSeen: published.value ? { url: page.finalUrl, time: published, note: "Publication on this page (only source checked)" } : null,
    flags: {
      agencyCredit: agency, otherChannel: news && !agency ? page.siteName ?? hostOf(page.finalUrl) : null, allRightsReserved: detectAllRightsReserved(page.copyrightNotice) && !official,
      synthetic: detectExplicitSynthetic(page.imageCaption, page.imageCredit, page.title) ? "explicit" : null, syntheticNote: detectExplicitSynthetic(page.imageCaption, page.imageCredit, page.title),
    },
    excerpt: [page.imageCredit, page.imageCaption].filter(Boolean).join(" — ") || null,
  };
}

async function aiScore(imageUrl: string | null): Promise<{ state: CheckState; note: string; score?: number }> {
  const { user, secret } = config.sightengine();
  if (!user || !secret) return { state: "not-checked", note: "No AI-image detector is configured (SIGHTENGINE_API_USER / SIGHTENGINE_API_SECRET). Only explicit disclosures were checked; ShotDesk does not estimate a probability itself." };
  if (!imageUrl) return { state: "not-checked", note: "No image was found to send to the detector." };
  try {
    const qs = new URLSearchParams({ url: imageUrl, models: "genai", api_user: user, api_secret: secret });
    const res = await apiFetch(`https://api.sightengine.com/1.0/check.json?${qs}`, { timeoutMs: 20_000 });
    const j = (await res.json()) as { status?: string; type?: { ai_generated?: number }; error?: { message?: string } };
    if (j.status !== "success" || typeof j.type?.ai_generated !== "number") return { state: "not-checked", note: `Detector did not answer: ${j.error?.message ?? `HTTP ${res.status}`}` };
    const s = j.type.ai_generated;
    const pct = `${Math.round(s * 100)}%`;
    if (s >= 0.5) return { state: "fail", score: s, note: `Sightengine's detector estimates ${pct} likely AI-generated. Rejected at 50% or above.` };
    if (s >= 0.2) return { state: "unknown", score: s, note: `Sightengine's detector estimates ${pct} likely AI-generated: borderline, a human must look closely.` };
    return { state: "pass", score: s, note: `Sightengine's detector estimates ${pct} likely AI-generated (below the 20% review line). A detector estimate is not proof.` };
  } catch (e) {
    return { state: "not-checked", note: `Detector unreachable: ${(e as Error).message}` };
  }
}

export async function checkVisual(url: string, incidentDate: string | null): Promise<VisualCheck> {
  if (!/^https?:\/\//i.test(url)) throw new Error("Paste a full link starting with http:// or https://");
  let a: Asset;
  let via: string;
  const cf = COMMONS_FILE.exec(url);
  const up = UPLOAD.exec(url);
  if (socialPlatform(url)) {
    a = { ...blankAsset(url), kind: "social-link", publisher: socialPlatform(url), flags: { socialPlatform: socialPlatform(url) } };
    via = "Social link (not opened: ShotDesk never fetches social media)";
  } else if (cf || up) {
    a = await fromCommons(cf ? cf[1] : `File:${up![1]}`);
    via = "Wikimedia Commons file page";
  } else {
    a = await fromPage(url);
    via = `Web page (${hostOf(a.sourceUrl)})`;
  }

  const rights = decideRights(a);
  const checks: VisualCheck["checks"] = [];
  const rightsState: CheckState = rights.label === "excluded" ? "fail" : rights.label === "green" || rights.label === "blue" ? "pass" : "unknown";
  checks.push({ key: "rights", name: "Rights", state: rightsState, note: rights.reason });

  if (a.kind === "social-link") {
    checks.push({ key: "date", name: "Date against the incident", state: "not-checked", note: "Social posts are not opened, so no date was read." });
  } else {
    const old = detectOldPictureWording(incidentDate, [a.description, a.excerpt].filter(Boolean).join(" ") || null, a.title);
    checks.push({ key: "old-wording", name: "Old-picture wording", state: old ? "fail" : "pass", note: old ? `${old}. The source marks it as an older or stand-in picture.` : "No “file photo”, “representative image”, archive wording or earlier year found in the caption or title." });
    const times = [a.captureAt, a.postedAt, a.earliestSeen?.time].filter((x) => x?.value);
    const rels = times.map((t) => relationToIncidentDate(t!, incidentDate, null));
    const shown = [...new Set(times.map((t) => describeTime(t!)))].join("; ");
    if (!incidentDate) checks.push({ key: "date", name: "Date against the incident", state: "not-checked", note: `No incident date given. Dates found: ${shown || "none"}.` });
    else if (rels.includes("before")) checks.push({ key: "date", name: "Date against the incident", state: "fail", note: `Dated ${shown}, before the incident date ${incidentDate}. It cannot show this event; at most it is labelled archive context.` });
    else if (rels.includes("same-day")) checks.push({ key: "date", name: "Date against the incident", state: "unknown", note: `Dated ${shown}, the same day as the incident. A same-day date does not prove it shows this event; a source statement or editor must confirm.` });
    else checks.push({ key: "date", name: "Date against the incident", state: "unknown", note: times.length ? `Dated ${shown}; not enough to place it on ${incidentDate}.` : "No date found for the picture." });
    checks.push({ key: "disclosure", name: "Synthetic disclosure", state: a.flags.synthetic ? "fail" : "pass", note: a.flags.synthetic ? `Disclosed as AI-generated or synthetic: ${a.flags.syntheticNote}` : "No AI-generated or synthetic label found in the caption, credit, title or categories." });
    const ai = await aiScore(a.mediaUrl);
    checks.push({ key: "ai-detector", name: "AI-image detector", state: ai.state, note: ai.note });
    checks.push({ key: "reverse", name: "Earliest appearance online", state: "not-checked", note: "No automated whole-web reverse-image search is connected. Check the earliest copy by hand (for example TinEye or Google Lens) before using it as current." });
  }

  const failed = checks.filter((c) => c.state === "fail");
  const datePass = checks.find((c) => c.key === "date")?.state === "unknown" && /same day/.test(checks.find((c) => c.key === "date")!.note);
  let verdict: VisualCheck["verdict"];
  if (failed.length) verdict = rightsState === "pass" && failed.every((c) => c.key === "date" || c.key === "old-wording") ? "usable-context" : "rejected";
  else if (rightsState === "pass") verdict = datePass ? "needs-review" : "usable-context";
  else verdict = "needs-review";
  const summary =
    verdict === "rejected"
      ? `Rejected: ${failed.map((c) => c.name.toLowerCase()).join(", ")}.`
      : verdict === "usable-context"
        ? failed.length
          ? "Rights are clear, but it is not a picture of this incident. Usable only as labelled archive context."
          : "Rights are clear. Usable as labelled context; nothing shows it is a picture of this incident."
        : rights.label === "link-only"
          ? "Social post: it can only be cited as a credited text link. To use the picture itself, ask the creator for permission."
          : rightsState === "pass"
          ? "Rights are clear and the date fits. A human must confirm it shows this event before it is used as current."
          : "Rights are not clear. A human editor must review before any use.";

  return {
    url,
    found: {
      title: a.title || null, publisher: a.publisher, creator: a.creator, caption: a.description, imageUrl: a.mediaUrl,
      posted: a.postedAt.value ? describeTime(a.postedAt) : null, captured: a.captureAt.value ? describeTime(a.captureAt) : null,
      licence: a.license.name ?? a.license.code, via,
    },
    rights,
    checks,
    verdict,
    summary,
  };
}
