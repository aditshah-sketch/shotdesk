import "server-only";
import recorded from "./fixture-translations.json";
import { insert, list, newId, remove, tx, update } from "../db";
import { checkTranslation, statusAfterChecks, type EditionStatus } from "@/lib/domain/translation";
import { resolveTag } from "@/lib/domain/languages";
import { getEdition, sourcePack, type EditionView } from "./editions";
import { currentRevision, edition as findEdition, type EditionData } from "./store";

// Fixture stories use RECORDED real machine-translation output (recorded by
// tests/live/record-fixture-translations.test.ts) so the offline demo works
// without network. The edition provider says so explicitly. Languages without
// a recording are reported as unavailable — never substituted.

type Rec = Record<string, { model: string; recordedAt: string; items: Record<string, { text: string; names?: Array<{ original: string; rendered: string }>; negationMarker?: string | null; qualifierMarkers?: Array<{ id: string; marker: string }>; attributionMarker?: string | null; backTranslation?: string | null }> }>;

export async function fixtureEdition(storyId: string, tag: string): Promise<EditionView> {
  const r = resolveTag(tag);
  if (!r) throw new Error("Unknown language");
  const t = r.script.tag;
  const existing = findEdition(storyId, t);
  if (existing && existing.data.status !== "stale") return getEdition(storyId, t)!;
  const rec = (recorded as Rec)[t];
  const rev = currentRevision(storyId);
  const pack = sourcePack(storyId);
  const rows = rec
    ? pack.flatMap((p) => {
        const x = rec.items[p.text];
        if (!x) return [];
        const checks = checkTranslation(p.facts, x.text, { names: x.names, negationMarker: x.negationMarker, qualifierMarkers: x.qualifierMarkers, attributionMarker: x.attributionMarker, backTranslation: x.backTranslation ?? null });
        return [{ itemId: p.id, tag: t, kind: p.kind, claimId: p.claimId, claimVersion: p.claimVersion, sentenceId: p.sentenceId, assetId: p.assetId, sourceText: p.text, text: x.text, checks, status: statusAfterChecks(checks), isQuotation: p.isQuotation, backTranslation: x.backTranslation ?? null }];
      })
    : [];
  const missing = pack.length - rows.length;
  const status: EditionStatus = !rec ? "unavailable" : rows.some((x) => x.status === "machine-draft") || missing ? "machine-draft" : "awaiting-review";
  const head = rows.find((x) => x.itemId === "headline");
  const data: EditionData = {
    tag: t,
    status,
    provider: rec ? `FIXTURE: recorded machine translation (${rec.model}, recorded ${rec.recordedAt.slice(0, 10)})` : null,
    revisionId: rev.id,
    createdAt: new Date().toISOString(),
    reviewedBy: null,
    reviewedAt: null,
    reviewerAttestation: null,
    unavailableReason: rec ? null : "Fixture mode has no recorded translation for this language, and fixture mode never calls a live provider. Request a human translation, or choose another language.",
    headline: head ? { text: head.text, claimIds: head.claimId ? [head.claimId] : [] } : null,
    summary: null,
    whereWhen: null,
    error: rec && missing ? `${missing} item(s) have no recorded translation (the story changed after recording).` : null,
  };
  tx(() => {
    const id = existing?.id ?? newId("ed");
    if (existing) {
      for (const x of list("translated_claims", { parent_id: id })) remove("translated_claims", x.id);
      update("language_editions", id, data, { status });
    } else insert("language_editions", id, data, { story_id: storyId, key: t, status });
    for (const row of rows) insert("translated_claims", newId("tc"), { ...row, editionId: id }, { story_id: storyId, parent_id: id, key: row.itemId, status: row.status });
  });
  return getEdition(storyId, t)!;
}
