// Script revisions. The original script is immutable; each edit creates a new
// revision. Sentence IDs stay stable for unchanged/lightly edited sentences so
// approvals can be invalidated precisely: only pairings whose clause changed —
// or whose meaning depends on a changed antecedent ("there") — become stale.

import { hasAnaphora, similarity, splitSentences, wordDiff } from "./text";
import type { Sentence } from "./types";

export interface SentenceChange {
  sentenceId: string;
  kind: "unchanged" | "edited" | "added" | "removed" | "antecedent-changed";
  before: string | null;
  after: string | null;
  diff: Array<{ op: "same" | "del" | "add"; text: string }>;
  note: string | null;
}

/**
 * Map the sentences of a new text onto previous sentence IDs.
 * `newId` creates IDs for genuinely new sentences.
 */
export function alignSentences(prev: Sentence[], nextText: string, newId: () => string): { sentences: Sentence[]; changes: SentenceChange[] } {
  const spans = splitSentences(nextText);
  const used = new Set<string>();
  const sentences: Sentence[] = spans.map((sp, i) => {
    // Prefer same position with decent similarity, then best match anywhere.
    let best: { s: Sentence; score: number } | null = null;
    for (const s of prev) {
      if (used.has(s.id)) continue;
      const score = similarity(s.text, sp.text) + (s.index === i ? 0.15 : 0);
      if (!best || score > best.score) best = { s, score };
    }
    const id = best && best.score >= 0.45 ? best.s.id : newId();
    used.add(id);
    return { id, index: i, start: sp.start, end: sp.end, text: sp.text };
  });

  const prevById = new Map(prev.map((s) => [s.id, s]));
  const changes: SentenceChange[] = [];
  const changedIds = new Set<string>();
  for (const s of sentences) {
    const old = prevById.get(s.id);
    if (!old) {
      changes.push({ sentenceId: s.id, kind: "added", before: null, after: s.text, diff: [{ op: "add", text: s.text }], note: null });
      changedIds.add(s.id);
    } else if (old.text !== s.text) {
      changes.push({ sentenceId: s.id, kind: "edited", before: old.text, after: s.text, diff: wordDiff(old.text, s.text), note: null });
      changedIds.add(s.id);
    } else changes.push({ sentenceId: s.id, kind: "unchanged", before: old.text, after: s.text, diff: [{ op: "same", text: s.text }], note: null });
  }
  for (const s of prev) if (!sentences.some((x) => x.id === s.id)) changes.push({ sentenceId: s.id, kind: "removed", before: s.text, after: null, diff: [{ op: "del", text: s.text }], note: null });

  // Dependent sentences: an unchanged sentence with "there"/"it" right after a changed one.
  for (let i = 1; i < sentences.length; i++) {
    const s = sentences[i];
    const prevS = sentences[i - 1];
    const c = changes.find((x) => x.sentenceId === s.id);
    if (c?.kind === "unchanged" && changedIds.has(prevS.id) && hasAnaphora(s.text)) {
      c.kind = "antecedent-changed";
      c.note = `This sentence refers back (“${anaphorWord(s.text)}”) to the previous sentence, which changed. Its meaning may have changed even though its words did not.`;
    }
  }
  return { sentences, changes };
}

function anaphorWord(s: string): string {
  return /\b(there|that area|the area|the site|the scene|nearby|it|they|those)\b|वहाँ|वहां|ಅಲ್ಲಿ|அங்கு|وہاں|そこ|allí|allá/iu.exec(s)?.[0] ?? "this";
}

/** Sentence IDs whose pairings and approvals must be re-evaluated. */
export function affectedSentenceIds(changes: SentenceChange[]): string[] {
  return changes.filter((c) => c.kind !== "unchanged").map((c) => c.sentenceId);
}
