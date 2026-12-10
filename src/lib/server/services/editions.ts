import "server-only";
import { z } from "zod";
import { audit, get, insert, list, newId, remove, tx, update } from "../db";
import { generateJson, UNTRUSTED_RULES } from "../providers/gemini";
import { machineTranslationUsable } from "@/lib/i18n/server";
import { resolveTag, SOURCE_LANGUAGE_NAMES } from "@/lib/domain/languages";
import { checkTranslation, statusAfterChecks, type EditionStatus, type SourceFacts, type TranslationSelfReport } from "@/lib/domain/translation";
import { extractNumbers } from "@/lib/domain/text";
import type { Claim, Incident, PairingDecision } from "@/lib/domain/types";
import { currentRevision, edition as findEdition, getStory, type EditionData, type ShotChoice, type TranslatedItemData } from "./store";

// Every edition is generated from the same versioned claims. Each translated
// item links to (claimId, claimVersion). Original-language evidence is never
// modified. Switching reader language never triggers a new incident search.

export interface SourceItem {
  id: string;
  kind: TranslatedItemData["kind"];
  claimId: string | null;
  claimVersion: number | null;
  sentenceId: string | null;
  assetId: string | null;
  text: string;
  facts: SourceFacts;
  isQuotation: boolean;
}

function factsOf(text: string, claim: Claim | null): SourceFacts {
  return {
    text,
    numbers: [...new Set(extractNumbers(text))],
    names: claim ? [...new Set(claim.entities.filter((e) => e.type === "place" || e.type === "person" || e.type === "organisation").map((e) => e.text).filter((n) => text.includes(n)))] : [],
    negated: claim ? claim.negated && text === claim.text : false,
    qualifiers: claim && text === claim.text ? claim.qualifiers.filter((q) => ["so-far", "reportedly", "alleged", "expected", "unconfirmed"].includes(q)) : [],
    attribution: claim && text === claim.text && claim.attribution && claim.attribution !== "attributed in text" ? claim.attribution : null,
    kind: claim?.kind ?? "text",
    units: [],
    timeWords: claim?.timeExpressions.map((t) => t.text) ?? [],
  };
}

/** The source pack every edition is built from (deterministic, claim-linked). */
export function sourcePack(storyId: string): SourceItem[] {
  const claims = list<Claim>("claims", { story_id: storyId }).filter((c) => c.meta.status === "current").map((c) => c.data);
  const rev = currentRevision(storyId);
  const order = new Map(rev.data.sentences.map((s) => [s.id, s.index]));
  claims.sort((a, b) => (order.get(a.sentenceId) ?? 0) - (order.get(b.sentenceId) ?? 0) || a.clauseId.localeCompare(b.clauseId));
  const items: SourceItem[] = [];
  const lead = claims[0];
  if (lead) items.push({ id: "headline", kind: "headline", claimId: lead.id, claimVersion: lead.version, sentenceId: lead.sentenceId, assetId: null, text: lead.text, facts: factsOf(lead.text, lead), isQuotation: false });
  for (const c of claims) {
    const quote = /["“«「][^"”»」]{3,}["”»」]/.test(c.text);
    items.push({ id: `claim:${c.id}`, kind: quote ? "quotation" : "claim", claimId: c.id, claimVersion: c.version, sentenceId: c.sentenceId, assetId: null, text: c.text, facts: factsOf(c.text, c), isQuotation: quote });
  }
  // Captions of chosen shots (linked to the sentence's lead claim)
  for (const ch of list<ShotChoice>("shot_choices", { story_id: storyId })) {
    if (!ch.data.pairingId) continue;
    const p = get<PairingDecision>("pairing_decisions", ch.data.pairingId)?.data;
    if (!p || p.stale) continue;
    const c = claims.find((x) => x.sentenceId === p.sentenceId) ?? null;
    items.push({ id: `caption:${p.sentenceId}`, kind: "caption", claimId: c?.id ?? null, claimVersion: c?.version ?? null, sentenceId: p.sentenceId, assetId: p.assetId, text: p.caption, facts: factsOf(p.caption, null), isQuotation: false });
    if (p.requiredLabel) items.push({ id: `label:${p.sentenceId}`, kind: "caption", claimId: c?.id ?? null, claimVersion: c?.version ?? null, sentenceId: p.sentenceId, assetId: p.assetId, text: p.requiredLabel, facts: factsOf(p.requiredLabel, null), isQuotation: false });
  }
  // Subtitles: one per sentence (the narration), linked to its claims
  for (const s of rev.data.sentences) {
    const c = claims.find((x) => x.sentenceId === s.id) ?? null;
    items.push({ id: `subtitle:${s.id}`, kind: "subtitle", claimId: c?.id ?? null, claimVersion: c?.version ?? null, sentenceId: s.id, assetId: null, text: s.text, facts: factsOf(s.text, c && c.text === s.text ? c : null), isQuotation: false });
  }
  return items;
}

const TOut = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      names: z.array(z.object({ original: z.string(), rendered: z.string() })).default([]),
      negationMarker: z.string().nullable().default(null),
      qualifierMarkers: z.array(z.object({ id: z.string(), marker: z.string() })).default([]),
      attributionMarker: z.string().nullable().default(null),
    }),
  ),
});
const T_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          text: { type: "string" },
          names: { type: "array", items: { type: "object", properties: { original: { type: "string" }, rendered: { type: "string" } }, required: ["original", "rendered"] } },
          negationMarker: { type: ["string", "null"], description: "exact substring of text carrying the negation" },
          qualifierMarkers: { type: "array", items: { type: "object", properties: { id: { type: "string" }, marker: { type: "string" } }, required: ["id", "marker"] } },
          attributionMarker: { type: ["string", "null"], description: "exact substring naming who said it" },
        },
        required: ["id", "text", "names", "negationMarker", "qualifierMarkers", "attributionMarker"],
      },
    },
  },
  required: ["items"],
};
const BOut = z.object({ items: z.array(z.object({ id: z.string(), english: z.string() })) });
const B_SCHEMA = { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { id: { type: "string" }, english: { type: "string" } }, required: ["id", "english"] } } }, required: ["items"] };

export async function machineTranslate(items: SourceItem[], tag: string, sourceLang: string) {
  const r = resolveTag(tag)!;
  const target = `${r.language.englishName} (${r.language.nativeName}), written in the ${r.script.englishName} script, BCP-47 ${r.script.tag}`;
  const { data, model } = await generateJson({
    system: `You translate verified news facts for readers. ${UNTRUSTED_RULES}
Target: ${target}. Source language: ${SOURCE_LANGUAGE_NAMES[sourceLang.split("-")[0]] ?? sourceLang}.
Accuracy rules — these are checked automatically:
- Keep every number exactly (you may use the target script's digits). Never add or drop numbers.
- Keep negation: "No casualties have been reported so far" must stay a negated, provisional statement. Never turn it into "there were no casualties".
- Keep uncertainty words (so far, reportedly, alleged, expected, unconfirmed) and attribution (who said it). An official's statement must stay attributed.
- Keep forecast vs observed, allegation vs fact, quotation vs paraphrase.
- People, place and organisation names: render them in the target script, and list each as {original, rendered} where "rendered" is the exact substring you used.
- Captions starting with "File image" or the label "FILE IMAGE" must clearly say the picture is an archive/file picture, not of this incident.
- Plain, clear language for general readers. Do not add facts or explanations.
- Return negationMarker / qualifierMarkers / attributionMarker as exact substrings of your translation.`,
    user: `<source>\n${JSON.stringify(items.map((i) => ({ id: i.id, kind: i.kind, text: i.text, numbers: i.facts.numbers, names: i.facts.names, negated: i.facts.negated, qualifiers: i.facts.qualifiers, attribution: i.facts.attribution })))}\n</source>`,
    schema: T_SCHEMA,
    validator: TOut,
    maxOutputTokens: 16000,
    timeoutMs: 120_000,
  });
  let back: Map<string, string> = new Map();
  try {
    const sensitive = data.items.filter((x) => {
      const src = items.find((i) => i.id === x.id);
      return src && (src.facts.negated || src.facts.qualifiers.length || src.facts.numbers.length);
    });
    if (sensitive.length) {
      const b = await generateJson({
        system: `Translate each text literally into English. Do not correct or improve it. ${UNTRUSTED_RULES}`,
        user: `<source>\n${JSON.stringify(sensitive.map((x) => ({ id: x.id, text: x.text })))}\n</source>`,
        schema: B_SCHEMA,
        validator: BOut,
        maxOutputTokens: 6000,
      });
      back = new Map(b.data.items.map((x) => [x.id, x.english]));
    }
  } catch {
    back = new Map(); // back-translation is only a signal; its absence is recorded per item
  }
  return { model, items: data.items, back };
}

export interface EditionView {
  edition: EditionData & { id: string };
  items: Array<TranslatedItemData & { id: string; source: SourceItem | null; stale: boolean }>;
}

export function getEdition(storyId: string, tag: string): EditionView | null {
  const e = findEdition(storyId, tag);
  if (!e) return null;
  const claims = new Map(list<Claim>("claims", { story_id: storyId }).map((c) => [c.id, c.data.version]));
  const pack = new Map(sourcePack(storyId).map((s) => [s.id, s]));
  const items = list<TranslatedItemData>("translated_claims", { parent_id: e.id }).map((t) => {
    const key = (t.data as TranslatedItemData & { itemId?: string }).itemId ?? "";
    const stale = t.data.status === "stale" || (t.data.claimId != null && claims.get(t.data.claimId) !== t.data.claimVersion);
    return { ...t.data, id: t.id, source: pack.get(key) ?? null, stale };
  });
  return { edition: { ...e.data, id: e.id }, items };
}

/** Create (or rebuild when stale) the machine-translated edition for a tag. */
export async function generateEdition(storyId: string, tag: string, opts: { force?: boolean } = {}): Promise<EditionView> {
  const story = getStory(storyId);
  if (!story) throw new Error("Story not found");
  const r = resolveTag(tag);
  if (!r) throw new Error(`Unknown language tag ${tag}`);
  const existing = findEdition(storyId, r.script.tag);
  if (existing && !opts.force && existing.data.status !== "stale" && existing.data.status !== "unavailable") return getEdition(storyId, r.script.tag)!;
  if (existing && (existing.data.status === "reviewed" || existing.data.status === "human-authored") && !opts.force) return getEdition(storyId, r.script.tag)!;
  const rev = currentRevision(storyId);
  const pack = sourcePack(storyId);
  const usable = machineTranslationUsable(r.script.tag);
  const baseEdition = (status: EditionStatus, extra: Partial<EditionData>): EditionData => ({
    tag: r.script.tag,
    status,
    provider: null,
    revisionId: rev.id,
    createdAt: new Date().toISOString(),
    reviewedBy: null,
    reviewedAt: null,
    reviewerAttestation: null,
    unavailableReason: null,
    headline: null,
    summary: null,
    whereWhen: null,
    error: null,
    ...extra,
  });
  if (!usable.ok) {
    return saveEdition(storyId, r.script.tag, baseEdition("unavailable", { unavailableReason: usable.reason }), []);
  }
  let translated;
  try {
    translated = await machineTranslate(pack, r.script.tag, story.data.scriptLanguage);
  } catch (e) {
    return saveEdition(storyId, r.script.tag, baseEdition("unavailable", { unavailableReason: `The machine translation provider could not produce this edition right now (${(e as Error).message}).`, error: (e as Error).message }), []);
  }
  const rows: Array<Omit<TranslatedItemData, "editionId"> & { itemId: string }> = [];
  for (const src of pack) {
    const t = translated.items.find((x) => x.id === src.id);
    if (!t) continue;
    const report: TranslationSelfReport = { names: t.names, negationMarker: t.negationMarker, qualifierMarkers: t.qualifierMarkers, attributionMarker: t.attributionMarker, backTranslation: translated.back.get(src.id) ?? null };
    const checks = checkTranslation(src.facts, t.text, report);
    rows.push({ itemId: src.id, tag: r.script.tag, kind: src.kind, claimId: src.claimId, claimVersion: src.claimVersion, sentenceId: src.sentenceId, assetId: src.assetId, sourceText: src.text, text: t.text, checks, status: statusAfterChecks(checks), isQuotation: src.isQuotation, backTranslation: report.backTranslation ?? null });
  }
  const missing = pack.filter((p) => !rows.some((x) => x.itemId === p.id));
  const status: EditionStatus = rows.length === 0 ? "unavailable" : missing.length || rows.some((x) => x.status === "machine-draft") ? "machine-draft" : "awaiting-review";
  const head = rows.find((x) => x.itemId === "headline");
  return saveEdition(
    storyId,
    r.script.tag,
    baseEdition(status, {
      provider: `machine: ${translated.model}`,
      headline: head ? { text: head.text, claimIds: head.claimId ? [head.claimId] : [] } : null,
      error: missing.length ? `${missing.length} item(s) were not returned by the provider.` : null,
      unavailableReason: rows.length === 0 ? "The provider returned no usable text." : null,
    }),
    rows,
  );
}

function saveEdition(storyId: string, tag: string, data: EditionData, rows: Array<Omit<TranslatedItemData, "editionId"> & { itemId: string }>): EditionView {
  tx(() => {
    const existing = findEdition(storyId, tag);
    const id = existing?.id ?? newId("ed");
    if (existing) {
      for (const t of list("translated_claims", { parent_id: id })) remove("translated_claims", t.id);
      update<EditionData>("language_editions", id, data, { status: data.status });
    } else insert<EditionData>("language_editions", id, data, { story_id: storyId, key: tag, status: data.status });
    for (const r of rows) insert("translated_claims", newId("tc"), { ...r, editionId: id }, { story_id: storyId, parent_id: id, key: r.itemId, status: r.status });
    audit(storyId, "edition.saved", { tag, status: data.status, items: rows.length });
  });
  return getEdition(storyId, tag)!;
}

/** Human-authored or imported edition (used when the provider lacks coverage). */
export function saveHumanEdition(storyId: string, tag: string, author: string, texts: Record<string, string>): EditionView {
  const r = resolveTag(tag);
  if (!r) throw new Error(`Unknown language tag ${tag}`);
  const rev = currentRevision(storyId);
  const pack = sourcePack(storyId);
  const rows = pack
    .filter((p) => texts[p.id]?.trim())
    .map((p) => {
      const text = texts[p.id].trim();
      const checks = checkTranslation(p.facts, text, {});
      return { itemId: p.id, tag: r.script.tag, kind: p.kind, claimId: p.claimId, claimVersion: p.claimVersion, sentenceId: p.sentenceId, assetId: p.assetId, sourceText: p.text, text, checks, status: "human-authored" as EditionStatus, isQuotation: p.isQuotation, backTranslation: null };
    });
  if (!rows.length) throw new Error("Provide at least one translated item.");
  const head = rows.find((x) => x.itemId === "headline");
  return saveEdition(storyId, r.script.tag, {
    tag: r.script.tag,
    status: "human-authored",
    provider: `human: ${author}`,
    revisionId: rev.id,
    createdAt: new Date().toISOString(),
    reviewedBy: null,
    reviewedAt: null,
    reviewerAttestation: null,
    unavailableReason: null,
    headline: head ? { text: head.text, claimIds: head.claimId ? [head.claimId] : [] } : null,
    summary: null,
    whereWhen: null,
    error: rows.length < pack.length ? `${pack.length - rows.length} item(s) not yet translated.` : null,
  }, rows);
}

/** Record a fluent human review. Blocked while any item is stale or fails a check. */
export function reviewEdition(storyId: string, tag: string, reviewer: string, attestation: string): EditionView {
  const v = getEdition(storyId, tag);
  if (!v) throw new Error("No edition to review");
  if (!reviewer.trim() || !attestation.trim()) throw new Error("Reviewer name and a fluency attestation are required.");
  if (v.items.some((i) => i.stale)) throw new Error("Some items are stale (the source claim changed). Regenerate or re-author them first.");
  const failing = v.items.filter((i) => i.checks.some((c) => c.ok === false));
  if (failing.length) throw new Error(`${failing.length} item(s) fail automatic checks (numbers, negation, qualifiers…). Correct them before approving.`);
  const pack = sourcePack(storyId);
  const missing = pack.filter((p) => !v.items.some((i) => (i as unknown as { itemId?: string }).itemId === p.id));
  if (missing.length) throw new Error(`${missing.length} item(s) have no translation yet.`);
  tx(() => {
    update<EditionData>("language_editions", v.edition.id, { ...stripId(v.edition), status: "reviewed", reviewedBy: reviewer.trim(), reviewedAt: new Date().toISOString(), reviewerAttestation: attestation.trim() }, { status: "reviewed" });
    for (const i of list<TranslatedItemData>("translated_claims", { parent_id: v.edition.id })) update("translated_claims", i.id, { ...i.data, status: "reviewed" }, { status: "reviewed" });
    audit(storyId, "edition.reviewed", { tag, reviewer });
  });
  return getEdition(storyId, tag)!;
}

/** Edit one translated item by hand (counts as human-authored text; needs review again). */
export function editTranslatedItem(storyId: string, tag: string, itemRowId: string, text: string, editor: string) {
  const v = getEdition(storyId, tag);
  const row = v?.items.find((i) => i.id === itemRowId);
  if (!v || !row) throw new Error("Item not found");
  const src = row.source;
  const checks = src ? checkTranslation(src.facts, text, {}) : [];
  const current = list<Claim>("claims", { story_id: storyId }).find((c) => c.id === row.claimId);
  update("translated_claims", itemRowId, { ...stripId(row), source: undefined, text, checks, status: "human-authored", claimVersion: current?.data.version ?? row.claimVersion }, { status: "human-authored" });
  update<EditionData>("language_editions", v.edition.id, { ...stripId(v.edition), status: v.edition.status === "reviewed" ? "human-authored" : v.edition.status, reviewedBy: null, reviewedAt: null }, { status: v.edition.status === "reviewed" ? "human-authored" : v.edition.status });
  audit(storyId, "edition.item-edited", { tag, itemRowId, editor });
}

function stripId<T extends { id?: string }>(x: T): Omit<T, "id"> {
  const { id: _id, ...rest } = x;
  void _id;
  return rest;
}

export function requestTranslation(storyId: string, tag: string, note: string | null) {
  insert("translation_requests", newId("trq"), { tag, note, requestedAt: new Date().toISOString(), status: "open" }, { story_id: storyId, key: tag, status: "open" });
}
export function requestLanguage(name: string, note: string | null) {
  const clean = name.trim().slice(0, 80);
  if (!clean) throw new Error("Language name is required");
  insert("language_requests", newId("lrq"), { name: clean, note: note?.slice(0, 300) ?? null, requestedAt: new Date().toISOString() }, { key: clean.toLowerCase(), status: "open" });
}

export function incidentFor(storyId: string): Incident | null {
  return list<Incident>("incidents", { story_id: storyId })[0]?.data ?? null;
}
