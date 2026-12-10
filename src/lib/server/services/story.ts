import "server-only";
import { audit, get, insert, list, newId, tx, update } from "../db";
import { analyzeScript, resolveIncidentTime, type Analysis } from "./analyze";
import { alignSentences, affectedSentenceIds, type SentenceChange } from "@/lib/domain/revisions";
import { TAXONOMY_VERSION, isValidPair } from "@/lib/domain/taxonomy";
import { resolveRelative, refineWithClockTime } from "@/lib/domain/time";
import type { Claim, Incident, PairingDecision, Sentence, TaxonomyAssignment } from "@/lib/domain/types";
import { claims as listClaims, currentRevision, getStory, incidents as listIncidents, type ApprovalData, type RevisionData, type StoryData, type TranslatedItemData } from "./store";
import { reevaluateSentences } from "./decide";

export interface CreateStoryInput {
  script: string;
  declaredLanguage: string | null;
  editorLanguage: string;
  readerTag: string;
  referenceTime?: string | null;
  mode?: "live" | "fixture";
  analysisOverride?: Analysis; // fixtures and tests
  fixtureLabel?: string | null;
}

export async function createStory(input: CreateStoryInput): Promise<string> {
  const script = input.script.replace(/\r\n/g, "\n").trim();
  if (script.length < 20) throw new Error("Script is too short to analyse (min 20 characters).");
  if (script.length > 8000) throw new Error("Script is too long (max 8,000 characters).");
  const referenceTime = input.referenceTime && !Number.isNaN(Date.parse(input.referenceTime)) ? new Date(input.referenceTime).toISOString() : new Date().toISOString();
  const analysis = input.analysisOverride ?? (await analyzeScript(script, referenceTime, input.declaredLanguage));
  const storyId = newId("sty");
  const revId = newId("rev");
  tx(() => {
    const sentences: Sentence[] = analysis.sentences.map((s) => ({ id: newId("sen"), index: s.index, start: s.start, end: s.end, text: s.text }));
    insert<RevisionData>("script_revisions", revId, { no: 1, text: script, author: "journalist", note: "Original script", createdAt: new Date().toISOString(), sentences, changes: null, parentId: null }, { story_id: storyId, key: "1" });
    insert<StoryData>(
      "stories",
      storyId,
      {
        title: analysis.incidents[0]?.label ?? sentences[0]?.text.slice(0, 80) ?? "Untitled story",
        mode: input.mode ?? "live",
        scriptLanguage: analysis.scriptLanguage,
        declaredScriptLanguage: input.declaredLanguage,
        editorLanguage: input.editorLanguage,
        defaultReaderTag: input.readerTag,
        referenceTime,
        currentRevisionId: revId,
        analysisMethod: input.analysisOverride ? (input.mode === "fixture" ? "fixture" : analysis.method) : analysis.method,
        analysisModel: analysis.model,
        analysisError: analysis.modelError,
        lastSearchRunId: null,
        fixtureLabel: input.fixtureLabel ?? null,
      },
      { mode: input.mode ?? "live", status: "analysed" },
    );
    persistAnalysis(storyId, revId, referenceTime, analysis, sentences);
    audit(storyId, "story.created", { method: analysis.method, model: analysis.model, error: analysis.modelError });
  });
  return storyId;
}

function persistAnalysis(storyId: string, revId: string, referenceTime: string, analysis: Analysis, sentences: Sentence[]) {
  const refToId = new Map<string, string>();
  for (const inc of analysis.incidents) {
    const id = newId("inc");
    refToId.set(inc.ref, id);
    const lead = analysis.sentences.find((x) => x.clauses.some((c) => c.incidentRef === inc.ref))?.text;
    const eventTime = resolveIncidentTime(inc, referenceTime, lead);
    const incident: Incident = {
      id,
      storyId,
      label: inc.label,
      location: inc.location,
      affectedAreas: inc.affectedAreas,
      eventTime,
      sourceLanguages: inc.sourceLanguages,
      reach: inc.reach,
      reachNote: inc.reachNote,
      stage: inc.stage,
      stageReason: inc.stageReason,
      priority: inc.priority,
      priorityReason: inc.priorityReason,
      asOf: new Date().toISOString(),
      searchPlan: { incident: inc.incidentQueries, context: inc.contextQueries },
    };
    insert("incidents", id, incident, { story_id: storyId });
    insert<TaxonomyAssignment>("taxonomy_assignments", newId("tax"), { id: "", incidentId: id, sectionId: inc.primary.sectionId, subsectionId: inc.primary.subsectionId, role: "primary", reason: inc.primary.reason, evidence: [sentences[0]?.text ?? ""], source: analysis.method === "model" ? "model" : "heuristic", taxonomyVersion: TAXONOMY_VERSION }, { story_id: storyId, parent_id: id, key: "primary" });
    for (const s of inc.secondary) {
      insert<TaxonomyAssignment>("taxonomy_assignments", newId("tax"), { id: "", incidentId: id, sectionId: s.sectionId, subsectionId: s.subsectionId, role: "secondary", reason: s.reason, evidence: [sentences[s.sentenceIndex]?.text ?? ""], source: analysis.method === "model" ? "model" : "heuristic", taxonomyVersion: TAXONOMY_VERSION }, { story_id: storyId, parent_id: id, key: "secondary" });
    }
  }
  const incById = new Map(analysis.incidents.map((i) => [i.ref, i]));
  analysis.sentences.forEach((s, si) => {
    s.clauses.forEach((c, ci) => {
      const inc = c.incidentRef ? incById.get(c.incidentRef) : analysis.incidents[0];
      const tz = inc?.location.timezone ?? null;
      const claimId = newId("clm");
      const claim: Claim = {
        id: claimId,
        version: 1,
        storyId,
        revisionId: revId,
        incidentId: (c.incidentRef && refToId.get(c.incidentRef)) || [...refToId.values()][0] || null,
        sentenceId: sentences[si].id,
        clauseId: `${sentences[si].id}.c${ci}`,
        text: c.text,
        kind: c.kind,
        attribution: c.attribution,
        qualifiers: c.qualifiers,
        negated: c.negated,
        quantities: c.quantities,
        entities: c.entities,
        timeExpressions: c.timeExpressions.map((t) => ({ text: t.text, term: t.term, resolved: resolveRelative(t.term, referenceTime, tz) })),
        status: c.attribution ? "attributed" : "script-only",
        evidenceIds: [],
      };
      insert("claims", claimId, { ...claim, history: [] }, { story_id: storyId, parent_id: sentences[si].id, key: claim.clauseId, status: "current" });
    });
  });
}

// ── Revisions ─────────────────────────────────────────────────────────────
export interface PairingEffect {
  sentenceId: string;
  assetId: string;
  before: PairingDecision["verdict"] | null;
  after: PairingDecision["verdict"] | null;
  approvalInvalidated: boolean;
  newPairingId: string | null;
  reasons: string[];
}

export interface RevisionResult {
  revisionId: string;
  changes: SentenceChange[];
  effects: PairingEffect[];
  staleTranslations: number;
}

export async function reviseScript(storyId: string, newText: string, author: string, note: string | null, baseRevisionId: string | null): Promise<RevisionResult> {
  const story = getStory(storyId);
  if (!story) throw new Error("Story not found");
  const prev = currentRevision(storyId);
  if (baseRevisionId && baseRevisionId !== prev.id) throw new ConflictError(`The script was revised by someone else (current revision ${prev.data.no}). Reload before editing.`);
  const text = newText.replace(/\r\n/g, "\n").trim();
  if (text === prev.data.text) return { revisionId: prev.id, changes: [], effects: [], staleTranslations: 0 };
  const { sentences, changes } = alignSentences(prev.data.sentences, text, () => newId("sen"));
  const affected = affectedSentenceIds(changes);
  const textChanged = changes.filter((c) => c.kind === "edited" || c.kind === "added").map((c) => c.sentenceId);

  // Re-analyse only claims of changed sentences; incidents and editor overrides are preserved.
  let analysis: Analysis | null = null;
  if (textChanged.length) analysis = story.data.mode === "fixture" ? (await import("./fixtures")).fixtureReanalysis(text) : await analyzeScript(text, story.data.referenceTime, story.data.declaredScriptLanguage);

  const revId = newId("rev");
  const result = tx(() => {
    insert<RevisionData>("script_revisions", revId, { no: prev.data.no + 1, text, author, note, createdAt: new Date().toISOString(), sentences, changes, parentId: prev.id }, { story_id: storyId, key: String(prev.data.no + 1) });
    update<StoryData>("stories", storyId, { ...story.data, currentRevisionId: revId });

    // Claims: version bump for changed sentences; carry unchanged forward.
    const incs = listIncidents(storyId);
    const existing = listClaims(storyId).filter((c) => c.meta.status === "current");
    let staleTranslations = 0;
    for (const s of sentences) {
      const own = existing.filter((c) => c.data.sentenceId === s.id);
      if (!textChanged.includes(s.id)) {
        for (const c of own) update("claims", c.id, { ...c.data, revisionId: revId, clauseId: c.data.clauseId });
        continue;
      }
      const aSent = analysis?.sentences.find((x) => x.text === s.text) ?? analysis?.sentences[s.index];
      const newClauses = aSent?.clauses ?? [{ text: s.text, start: s.start, end: s.end, incidentRef: null, kind: "observed" as const, attribution: null, qualifiers: [], negated: false, quantities: [], entities: [], timeExpressions: [] }];
      newClauses.forEach((c, ci) => {
        const old = own[ci];
        const inc = incs.find((i) => i.id === (old?.data.incidentId ?? incs[0]?.id));
        const tz = inc?.data.location.timezone ?? null;
        const base = {
          storyId,
          revisionId: revId,
          incidentId: inc?.id ?? null,
          sentenceId: s.id,
          clauseId: `${s.id}.c${ci}`,
          text: c.text,
          kind: c.kind,
          attribution: c.attribution,
          qualifiers: c.qualifiers,
          negated: c.negated,
          quantities: c.quantities,
          entities: c.entities,
          timeExpressions: c.timeExpressions.map((t) => ({ text: t.text, term: t.term, resolved: resolveRelative(t.term, story.data.referenceTime, tz) })),
          status: (c.attribution ? "attributed" : "script-only") as Claim["status"],
          evidenceIds: old?.data.evidenceIds ?? [],
        };
        if (old) {
          const hist = ((old.data as Claim & { history?: unknown[] }).history ?? []) as unknown[];
          update("claims", old.id, { ...base, id: old.id, version: old.data.version + 1, history: [...hist, { version: old.data.version, text: old.data.text, revisionId: old.data.revisionId, quantities: old.data.quantities, negated: old.data.negated, qualifiers: old.data.qualifiers }] }, { key: base.clauseId });
        } else {
          const id = newId("clm");
          insert("claims", id, { ...base, id, version: 1, history: [] }, { story_id: storyId, parent_id: s.id, key: base.clauseId, status: "current" });
        }
      });
      for (const extra of own.slice(newClauses.length)) update("claims", extra.id, extra.data, { status: "retired" });
    }
    for (const c of changes.filter((x) => x.kind === "removed")) for (const cl of existing.filter((x) => x.data.sentenceId === c.sentenceId)) update("claims", cl.id, cl.data, { status: "retired" });

    // Translations linked to changed claims become stale.
    const current = new Map(listClaims(storyId).map((c) => [c.id, c.data.version]));
    for (const t of list<TranslatedItemData>("translated_claims", { story_id: storyId })) {
      if (t.data.claimId && current.get(t.data.claimId) !== t.data.claimVersion && t.data.status !== "stale") {
        update("translated_claims", t.id, { ...t.data, status: "stale" }, { status: "stale" });
        staleTranslations++;
      }
    }
    if (staleTranslations) for (const e of list<{ status: string }>("language_editions", { story_id: storyId })) update("language_editions", e.id, { ...e.data, status: "stale" }, { status: "stale" });

    // Pairings for affected sentences: mark stale and invalidate approvals; unaffected pairings move to the new revision untouched.
    const effects: PairingEffect[] = [];
    for (const p of list<PairingDecision>("pairing_decisions", { story_id: storyId })) {
      if (p.data.stale) continue;
      if (affected.includes(p.data.sentenceId)) {
        update("pairing_decisions", p.id, { ...p.data, stale: true }, { status: "stale" });
        const appr = list<ApprovalData>("editorial_approvals", { story_id: storyId, parent_id: p.id }).find((a) => a.data.status === "active");
        if (appr) update("editorial_approvals", appr.id, { ...appr.data, status: "invalidated", invalidatedReason: `Line changed in revision ${prev.data.no + 1}` }, { status: "invalidated" });
        effects.push({ sentenceId: p.data.sentenceId, assetId: p.data.assetId, before: p.data.verdict, after: null, approvalInvalidated: !!appr, newPairingId: null, reasons: [] });
      } else {
        // Carry the unaffected decision forward to the new revision (same clause text).
        update("pairing_decisions", p.id, { ...p.data, revisionId: revId });
        const appr = list<ApprovalData>("editorial_approvals", { story_id: storyId, parent_id: p.id }).find((a) => a.data.status === "active");
        if (appr) update("editorial_approvals", appr.id, { ...appr.data, revisionId: revId });
      }
    }
    audit(storyId, "script.revised", { revisionId: revId, affected, author });
    return { effects, staleTranslations };
  });

  // Re-evaluate affected sentences against the same assets.
  const reeval = await reevaluateSentences(storyId, affected);
  for (const e of result.effects) {
    const n = reeval.find((r) => r.sentenceId === e.sentenceId && r.assetId === e.assetId);
    if (n) {
      e.after = n.verdict;
      e.newPairingId = n.id;
      e.reasons = n.reasons;
    }
  }
  return { revisionId: revId, changes, effects: result.effects, staleTranslations: result.staleTranslations };
}

export class ConflictError extends Error {}

export function overrideTaxonomy(storyId: string, incidentId: string, sectionId: string, subsectionId: string, editor: string, reason: string): void {
  if (!isValidPair(sectionId, subsectionId)) throw new Error("Subsection does not belong to that section.");
  tx(() => {
    const cur = list<TaxonomyAssignment>("taxonomy_assignments", { story_id: storyId, parent_id: incidentId, key: "primary" });
    for (const c of cur) update("taxonomy_assignments", c.id, c.data, { key: "primary-superseded" });
    insert<TaxonomyAssignment>("taxonomy_assignments", newId("tax"), { id: "", incidentId, sectionId, subsectionId, role: "primary", reason: `Editor override by ${editor}: ${reason}`, evidence: [], source: "editor", taxonomyVersion: TAXONOMY_VERSION }, { story_id: storyId, parent_id: incidentId, key: "primary" });
    audit(storyId, "taxonomy.override", { incidentId, sectionId, subsectionId, editor });
  });
}

export function updateIncidentLocation(storyId: string, incidentId: string, patch: { name: string; timezone: string | null; country: string | null }, editor: string) {
  const inc = get<Incident>("incidents", incidentId);
  if (!inc || inc.meta.story_id !== storyId) throw new Error("Incident not found");
  const story = getStory(storyId)!;
  const location = { ...inc.data.location, name: patch.name, country: patch.country, timezone: patch.timezone, ambiguous: !patch.timezone, ambiguityNote: patch.timezone ? null : inc.data.location.ambiguityNote };
  const term = (inc.data.eventTime.basis.match(/“([a-z ]+)”/)?.[1] ?? "today").replace(/ /g, "-");
  const lead = currentRevision(storyId).data.sentences[0]?.text ?? "";
  const eventTime = refineWithClockTime(resolveRelative(term as never, story.data.referenceTime, patch.timezone), lead);
  update<Incident>("incidents", incidentId, { ...inc.data, location, eventTime, asOf: new Date().toISOString() });
  audit(storyId, "incident.location", { incidentId, editor, ...patch });
}
