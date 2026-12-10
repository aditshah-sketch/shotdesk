// Rights policy. Deterministic, server-side, and never overridden by a model.
// Precedence: link-only social → hard exclusions → holds for conflicts/unknown
// terms → green → blue → yellow (review queue) → hold.
// Labels are indicative. A human editor reviews every visual before publication.

import type { Asset, LicenseInfo, RightsDecision } from "./types";

export const POLICY_VERSION = "rights-2026-12-10.1";
export const RIGHTS_DISCLAIMER = "Rights labels are indicative. A human editor reviews every visual before publication.";

// ── Detection helpers ─────────────────────────────────────────────────────
const SOCIAL_HOSTS: Array<[RegExp, string]> = [
  [/(^|\.)(twitter|x)\.com$/i, "X (Twitter)"],
  [/(^|\.)t\.co$/i, "X (Twitter)"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.watch$|(^|\.)fb\.com$/i, "Facebook"],
  [/(^|\.)instagram\.com$/i, "Instagram"],
  [/(^|\.)threads\.(net|com)$/i, "Threads"],
  [/(^|\.)tiktok\.com$/i, "TikTok"],
  [/(^|\.)reddit\.com$|(^|\.)redd\.it$/i, "Reddit"],
  [/(^|\.)t\.me$|(^|\.)telegram\.(me|org)$/i, "Telegram"],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/i, "YouTube"],
  [/(^|\.)linkedin\.com$/i, "LinkedIn"],
  [/(^|\.)bsky\.app$/i, "Bluesky"],
  [/(^|\.)weibo\.(com|cn)$/i, "Weibo"],
  [/(^|\.)vk\.com$/i, "VK"],
  [/(^|\.)sharechat\.com$/i, "ShareChat"],
  [/(^|\.)kooapp\.com$/i, "Koo"],
  [/(^|\.)snapchat\.com$/i, "Snapchat"],
  [/(^|\.)whatsapp\.com$/i, "WhatsApp"],
  [/(^|\.)line\.me$/i, "LINE"],
];

/** Returns the platform name when a URL is a social post. Pure string check — never fetches. */
export function socialPlatform(url: string): string | null {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  for (const [re, name] of SOCIAL_HOSTS) if (re.test(host)) return name;
  return null;
}

const AGENCIES = [
  "Reuters", "Associated Press", "AP Photo", "AP/", "(AP)", "AFP", "Agence France-Presse", "Getty", "Getty Images", "PTI", "Press Trust of India",
  "ANI", "Asian News International", "IANS", "EPA", "EFE", "Xinhua", "Kyodo", "Jiji", "Yonhap", "Bloomberg", "UNI", "dpa", "ANSA", "Anadolu",
  "Sipa", "NurPhoto", "SOPA Images", "ZUMA", "Imago", "Alamy", "Shutterstock", "iStock", "Adobe Stock", "Dreamstime", "123RF", "Depositphotos", "Pixsell",
];
const STOCK = ["Shutterstock", "iStock", "Getty Images", "Alamy", "Adobe Stock", "Dreamstime", "123RF", "Depositphotos", "Pond5", "Storyblocks"];

function containsTerm(hay: string, term: string): boolean {
  if (/^[\w ]+$/.test(term)) return new RegExp(`(^|[^\\p{L}])${term.replace(/ /g, "\\s+")}($|[^\\p{L}])`, "iu").test(hay);
  return hay.toLowerCase().includes(term.toLowerCase());
}

export function detectAgency(...fields: Array<string | null | undefined>): string | null {
  const hay = fields.filter(Boolean).join(" • ");
  if (!hay) return null;
  for (const a of AGENCIES) if (containsTerm(hay, a)) return a.replace(/[(/)]/g, "").trim();
  return null;
}
export function detectStock(...fields: Array<string | null | undefined>): string | null {
  const hay = fields.filter(Boolean).join(" ");
  for (const a of STOCK) if (containsTerm(hay, a)) return a;
  return null;
}
export function detectAllRightsReserved(...fields: Array<string | null | undefined>): boolean {
  const hay = fields.filter(Boolean).join(" ");
  return /all rights reserved|©\s*\d{4}.*(rights reserved)|無断転載|무단 전재|सर्वाधिकार सुरक्षित|todos los derechos reservados|tous droits réservés/i.test(hay);
}
export function detectExplicitSynthetic(...fields: Array<string | null | undefined>): string | null {
  const hay = fields.filter(Boolean).join(" ");
  const m = /\b(AI[- ]generated|generated (?:by|with) (?:AI|artificial intelligence|Midjourney|DALL[·-]?E|Stable Diffusion|Firefly|Imagen|Gemini)|Midjourney|DALL[·-]?E|Stable Diffusion|synthetic image|deepfake|Category:AI-generated)\b/i.exec(hay);
  return m ? m[0] : null;
}

// ── Licence normalisation ─────────────────────────────────────────────────
export function normalizeLicense(name: string | null | undefined, url?: string | null): Pick<LicenseInfo, "code" | "version"> {
  const n = `${name ?? ""} ${url ?? ""}`.toLowerCase();
  if (!n.trim()) return { code: null, version: null };
  const ver = /(\d\.\d)/.exec(n)?.[1] ?? null;
  if (/\bcc0\b|publicdomain\/zero|cc-zero/.test(n)) return { code: "cc0", version: "1.0" };
  if (/public ?domain|\bpd\b|pd-|publicdomain\/mark|no known copyright|pdm/.test(n)) return { code: "pd", version: null };
  if (/godl|government open data licen[cs]e.{0,10}india|data\.gov\.in\/.*licen/.test(n)) return { code: "godl-india", version: "1.0" };
  if (/public data licen[cs]e|公共データ利用規約|pdl ?1\.0|政府標準利用規約/.test(n)) return { code: "pdl-japan", version: "1.0" };
  if (/open government licen[cs]e|\bogl\b/.test(n)) return { code: "ogl", version: ver };
  const cc = /\bcc[- ]?(by(?:[- ](?:nc|nd|sa)){0,2})\b|licenses\/(by(?:-(?:nc|nd|sa)){0,2})\//.exec(n);
  if (cc) {
    const kind = (cc[1] ?? cc[2]).replace(/ /g, "-");
    return { code: `cc-${kind}`, version: ver };
  }
  if (/all rights reserved|©|copyright/.test(n)) return { code: "arr", version: null };
  return { code: "custom", version: ver };
}

export function licenseDisplay(l: LicenseInfo): string {
  if (!l.code) return "No licence found";
  const v = l.version ? ` ${l.version}` : "";
  switch (l.code) {
    case "cc0":
      return "CC0 1.0 (public domain dedication)";
    case "pd":
      return l.name ? `Public domain (${l.name})` : "Public domain";
    case "godl-india":
      return "Government Open Data License – India";
    case "pdl-japan":
      return "Public Data License 1.0 (Japan)";
    case "ogl":
      return `Open Government Licence${v}`;
    case "arr":
      return "All rights reserved";
    case "custom":
      return l.name ? `Custom terms: ${l.name}` : "Custom terms";
    default:
      return `${l.code.toUpperCase().replace(/^CC-/, "CC ").replace(/-/g, "-")}${v}`;
  }
}

export interface UseContext {
  /** Publication channels for this export */
  channels: string[];
  /** A crop/reframe (e.g. vertical) is applied */
  modified: boolean;
}

export const DEFAULT_USE: UseContext = { channels: ["website", "broadcast", "social-video"], modified: false };

/** TASL credit: Title, Author, Source, Licence (+ modification statement). */
export function buildCredit(a: Asset, modified = false): string | null {
  const l = a.license;
  const creator = a.creator ?? a.rightsHolder;
  if (!creator) return null;
  const parts: string[] = [];
  const title = a.title && !/^File:/i.test(a.title) ? a.title : a.title?.replace(/^File:/i, "").replace(/\.[a-z0-9]{3,4}$/i, "");
  parts.push(`${title ? `“${title}” ` : ""}by ${creator}`);
  const src = a.provider === "wikimedia-commons" ? "Wikimedia Commons" : a.publisher ?? hostOf(a.sourceUrl);
  if (src) parts.push(`via ${src}`);
  const lic = licenseDisplay(l);
  parts.push(l.url ? `${lic} (${l.url})` : lic);
  let credit = parts.join(", ");
  if (modified) credit += ". Cropped and captioned from the original";
  return credit;
}

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

// Hosts whose content is first-party release of a public body.
export function isOfficialHost(url: string): boolean {
  const h = hostOf(url) ?? "";
  return /(\.gov(\.[a-z]{2})?|\.gov\.in|\.nic\.in|\.go\.jp|\.gob\.[a-z]{2}|\.gouv\.fr|\.gc\.ca|\.govt\.nz|\.gov\.uk|\.mil|\.int|\.lg\.jp|\.metro\.tokyo\.lg\.jp|\.police\.uk|\.fire\.ca\.gov)$/i.test(h) || /^(pib|mha|ndma|imd)\.gov\.in$/i.test(h);
}

const NEWS_PUBLISHER_HINT = /news|times|post|herald|tribune|express|today|tv|channel|media|daily|journal|gazette|chronicle|hindu|ndtv|nhk|bbc|cnn|asahi|yomiuri|mainichi|nikkei|tbs|fnn|ntv|abc|cbs|nbc|fox|sky|aljazeera|reuters|apnews|guardian|telegraph|mirror|india|dna|news18|zee|aaj|republic|wion|firstpost|scroll|print|wire|mint|moneycontrol|elpais|lemonde|spiegel|yahoo/i;
export function looksLikeNewsPublisher(url: string, publisher?: string | null): boolean {
  const h = hostOf(url) ?? "";
  if (isOfficialHost(url)) return false;
  return NEWS_PUBLISHER_HINT.test(h) || NEWS_PUBLISHER_HINT.test(publisher ?? "");
}

// ── The decision ──────────────────────────────────────────────────────────
export function decideRights(a: Asset, use: UseContext = DEFAULT_USE, grant?: GrantView | null): RightsDecision {
  const base = { assetId: a.id, policyVersion: POLICY_VERSION };
  const credit = buildCredit(a, use.modified);
  const ex = (code: string, reason: string, basis: string[], resolveBy: string | null = null): RightsDecision => ({
    ...base,
    label: "excluded",
    code,
    reason,
    basis,
    conditions: [],
    credit: null,
    resolveBy,
  });
  const hold = (code: string, reason: string, basis: string[], resolveBy: string): RightsDecision => ({ ...base, label: "hold", code, reason, basis, conditions: [], credit: null, resolveBy });

  // 1. Social posts: credited text links only.
  const platform = a.flags.socialPlatform ?? socialPlatform(a.sourceUrl);
  if (platform || a.kind === "social-link") {
    return {
      ...base,
      label: "link-only",
      code: "social-link-only",
      reason: `${platform ?? "Social"} post: shown only as a credited text link. ShotDesk never downloads, embeds, screenshots, thumbnails or re-hosts social media.`,
      basis: [`Source host: ${hostOf(a.sourceUrl)}`],
      conditions: ["Link only", "No playable media"],
      credit: `Post by ${a.creator ?? "the account holder"} on ${platform ?? "social media"}: ${a.sourceUrl}`,
      resolveBy: "Ask the original creator for permission through a contributor request.",
    };
  }
  if (a.kind === "text-card") {
    return { ...base, label: "green", code: "text-card", reason: "Text card written by the newsroom citing a verified statement; no third-party imagery.", basis: a.evidenceIds.map((e) => `Evidence ${e}`), conditions: ["Cite the statement's source on screen"], credit: a.publisher ? `Source: ${a.publisher}` : null, resolveBy: null };
  }

  // Contributor originals are governed by their scoped grant.
  if (a.provider === "contributor") return decideContributor(a, use, grant ?? null);

  // 2. Hard exclusions.
  if (a.flags.synthetic === "explicit")
    return ex("synthetic", `Explicitly disclosed as synthetic/AI-generated (${a.flags.syntheticNote ?? "disclosure found"}). Synthetic depictions are never used as news visuals.`, [a.flags.syntheticNote ?? "disclosure"]);
  if (a.flags.manipulated) return ex("manipulated", `Materially edited: ${a.flags.manipulated}.`, [a.flags.manipulated]);
  const agency = a.flags.agencyCredit ?? detectAgency(a.creator, a.rightsHolder, a.license.terms, a.description, a.flags.watermark);
  if (agency)
    return ex(
      "agency",
      `Credited to news agency or stock library “${agency}”. Agency, wire and stock imagery is excluded, even when it appears on an official or third-party page.`,
      [`Credit/metadata mentions ${agency}`],
      "Licence it through the newsroom's agency subscription outside ShotDesk.",
    );
  const stock = a.flags.stockSource ?? detectStock(a.sourceUrl, a.publisher);
  if (stock) return ex("stock", `Stock library content (${stock}).`, [stock]);
  if (a.flags.watermark) return ex("watermark", `Visible watermark or logo: ${a.flags.watermark}. Watermarked agency/stock/channel imagery is excluded.`, [a.flags.watermark]);
  if (a.flags.otherChannel) return ex("other-channel", `Content of another news outlet (${a.flags.otherChannel}). Other channels' footage and photos are excluded.`, [a.flags.otherChannel], "Contact the outlet's syndication desk outside ShotDesk.");
  if (a.flags.brandOwned) return ex("brand-owned", `Brand-owned marketing content (${a.flags.brandOwned}).`, [a.flags.brandOwned]);
  if (a.flags.allRightsReserved || a.license.code === "arr" || detectAllRightsReserved(a.license.terms, a.license.name))
    return ex("all-rights-reserved", "Marked “All rights reserved”; no reuse permission.", [a.license.name ?? a.license.terms ?? "rights notice"], "Request permission from the rights holder.");

  // 3. Contradictions and missing ownership.
  if (a.flags.ownershipConflict) return hold("ownership-conflict", `Conflicting rights evidence: ${a.flags.ownershipConflict}.`, [a.flags.ownershipConflict], "Resolve who owns the image (creator vs uploader vs page owner).");
  const owner = a.creator ?? a.rightsHolder;
  if (!owner && a.license.code !== "pd" && a.license.code !== "cc0")
    return ex("unknown-owner", "No identifiable creator or rights holder. Material with unclear ownership is excluded.", ["Creator: not found", "Rights holder: not found"], "Identify the original creator.");

  // 4. Licence-based labels.
  const lic = a.license;
  const licBasis = [`Licence: ${licenseDisplay(lic)}${lic.url ? ` — ${lic.url}` : ""}`, `Creator: ${a.creator ?? "—"}`, a.uploader && a.uploader !== a.creator ? `Uploader (not creator): ${a.uploader}` : null].filter(Boolean) as string[];
  switch (lic.code) {
    case "cc0":
    case "pd":
      if (!lic.name && !lic.url) return hold("pd-unevidenced", "Public-domain status claimed without a stated basis.", licBasis, "Find the public-domain rationale on the source page.");
      return { ...base, label: "green", code: lic.code, reason: lic.code === "cc0" ? "CC0 dedication: free to use without mandatory credit." : `Public domain (${lic.name ?? "stated on source"}): free to use without mandatory credit.`, basis: licBasis, conditions: ["Courtesy credit recommended"], credit, resolveBy: null };
    case "cc-by":
      return { ...base, label: "blue", code: "cc-by", reason: `${licenseDisplay(lic)}: free to use with credit to ${owner} and a licence link.`, basis: licBasis, conditions: ["Show credit", "Link licence", use.modified ? "State modifications (cropped)" : "Indicate if modified"], credit, resolveBy: null };
    case "cc-by-sa":
      return { ...base, label: "blue", code: "cc-by-sa", reason: `${licenseDisplay(lic)}: free with credit; share-alike applies to adaptations.`, basis: licBasis, conditions: ["Show credit", "Link licence", "Share-alike: crops or edits make an adaptation that must be released under CC BY-SA — export unmodified or get editor sign-off"], credit, resolveBy: null };
    case "godl-india":
    case "pdl-japan":
    case "ogl":
      return { ...base, label: "blue", code: lic.code, reason: `${licenseDisplay(lic)}: open government licence requiring attribution.`, basis: licBasis, conditions: ["Show credit with source", "Link licence"], credit: credit ?? `Source: ${a.publisher ?? hostOf(a.sourceUrl)} (${licenseDisplay(lic)})`, resolveBy: null };
    case "cc-by-nc":
    case "cc-by-nc-sa":
    case "cc-by-nc-nd":
      return hold("non-commercial", `${licenseDisplay(lic)}: NonCommercial terms. Newsroom publication is treated as commercial use, so this is not ordinary CC BY.`, licBasis, "Ask the creator for a direct permission grant.");
    case "cc-by-nd":
      return hold("no-derivatives", `${licenseDisplay(lic)}: NoDerivatives terms. Required on-screen labels, crops and edits cannot be guaranteed.`, licBasis, "Ask the creator for permission to crop and caption.");
    case "custom":
      return hold("custom-terms", `Custom terms (“${lic.name ?? "unspecified"}”) that ShotDesk cannot verify automatically.`, licBasis, "An editor must read the terms on the source page.");
  }

  // 5. No explicit licence: first-party official releases may qualify for review.
  if (a.provider === "web-page" && isOfficialHost(a.sourceUrl) && owner) {
    return {
      ...base,
      label: "yellow",
      code: "official-release-review",
      reason: `First-party release by ${owner} with no explicit reuse licence. A government domain does not by itself grant permission. Possible limited news use of an official handout — needs qualified human review.`,
      basis: [`Published on ${hostOf(a.sourceUrl)}`, "No licence statement found"],
      conditions: ["Out of default export", "Editor must record a fair-dealing/fair-use rationale and publication territories"],
      credit: `Source: ${owner} (${hostOf(a.sourceUrl)})`,
      resolveBy: "Find the site's reuse terms or ask the press office for a release.",
    };
  }
  return hold("no-licence", "No reuse licence or permission found. Missing permission alone gives no fair-use rationale.", licBasis, "Find a licence, or request permission from the creator.");
}

// ── Contributor grants ───────────────────────────────────────────────────
export interface GrantView {
  id: string;
  status: "active" | "withdrawn" | "expired" | "declined";
  channels: string[];
  geography: string;
  expiresAt: string | null;
  allowEdits: boolean;
  credit: string;
  storyId: string;
  consentText: string;
}

export function decideContributor(a: Asset, use: UseContext, grant: GrantView | null, now = new Date()): RightsDecision {
  const base = { assetId: a.id, policyVersion: POLICY_VERSION };
  if (!grant) return { ...base, label: "hold", code: "no-grant", reason: "Contributor original without a recorded permission grant.", basis: [], conditions: [], credit: null, resolveBy: "Record the contributor's scoped grant." };
  if (grant.storyId !== a.storyId) return { ...base, label: "excluded", code: "grant-other-story", reason: "This grant covers a different story.", basis: [`Grant ${grant.id}`], conditions: [], credit: null, resolveBy: "Ask the contributor for permission for this story." };
  if (grant.status !== "active") return { ...base, label: "excluded", code: `grant-${grant.status}`, reason: `Contributor permission is ${grant.status}.`, basis: [`Grant ${grant.id}`], conditions: [], credit: null, resolveBy: "Ask the contributor for renewed consent." };
  if (grant.expiresAt && Date.parse(grant.expiresAt) <= now.getTime())
    return { ...base, label: "excluded", code: "grant-expired", reason: `Contributor permission expired on ${grant.expiresAt.slice(0, 10)}.`, basis: [`Grant ${grant.id}`], conditions: [], credit: null, resolveBy: "Ask the contributor for renewed consent." };
  const missing = use.channels.filter((c) => !grant.channels.includes(c));
  if (missing.length)
    return {
      ...base,
      label: "excluded",
      code: "grant-channel",
      reason: `Permission covers ${grant.channels.join(", ")} only; not ${missing.join(", ")}.`,
      basis: [`Grant ${grant.id}: “${grant.consentText.slice(0, 140)}”`],
      conditions: [],
      credit: null,
      resolveBy: "Ask the contributor to extend permission to the missing channels.",
    };
  if (use.modified && !grant.allowEdits)
    return { ...base, label: "excluded", code: "grant-no-edits", reason: "Contributor did not permit crops or edits.", basis: [`Grant ${grant.id}`], conditions: [], credit: null, resolveBy: "Export uncropped or ask for edit permission." };
  return {
    ...base,
    label: "blue",
    code: "scoped-permission",
    reason: `Direct permission from the contributor, scoped to this story only (${grant.channels.join(", ")}; ${grant.geography}${grant.expiresAt ? `; until ${grant.expiresAt.slice(0, 10)}` : ""}). This is not a public licence.`,
    basis: [`Grant ${grant.id}: “${grant.consentText.slice(0, 160)}”`],
    conditions: ["Story-scoped permission", `Credit: ${grant.credit}`, grant.allowEdits ? "Edits allowed" : "No edits"],
    credit: grant.credit,
    resolveBy: null,
  };
}

export function isUsableLabel(l: RightsDecision["label"]): boolean {
  return l === "green" || l === "blue";
}
