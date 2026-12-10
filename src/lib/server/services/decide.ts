import "server-only";
import { audit, get, insert, list, newId, tx, update, upsert } from "../db";
import { evaluatePairing, type ModelVisualAssessment } from "@/lib/domain/pairing";
import { decideRights, DEFAULT_USE, isUsableLabel } from "@/lib/domain/rights";
import type { Asset, Claim, Incident, PairingDecision, RightsDecision } from "@/lib/domain/types";
import type { GrantView } from "@/lib/domain/rights";
import { currentRevision, type ApprovalData, type GrantData, type ShotChoice } from "./store";

// Rights + pairing decisions for a story, and the per-line shot proposal.

export function grantForAsset(storyId: string, assetId: string): GrantView | null {
  const g = list<GrantData>("contributor_grants", { story_id: storyId }).find((x) => x.data.assetId === assetId);
  return g ? g.data : null;
}

export function refreshRights(storyId: string): Map<string, RightsDecision> {
  const out = new Map<string, RightsDecision>();
  for (const a of list<Asset>("assets", { story_id: storyId })) {
    const d = decideRights(a.data, DEFAULT_USE, grantForAsset(storyId, a.id));
    upsert<RightsDecision>("rights_decisions", `rd_${a.id}`, d, { story_id: storyId, parent_id: a.id, status: d.label });
    out.set(a.id, d);
  }
  return out;
}

function modelFor(a: Asset): ModelVisualAssessment | null {
  const m = (a as Asset & { vision?: ModelVisualAssessment & { perClause?: Record<string, ModelVisualAssessment> } }).vision;
  return m ?? null;
}

/** Score for choosing the proposal: eligible usable rights first, incident before context when equally eligible. */
function score(p: PairingDecision, r: RightsDecision | undefined): number {
  let s = 0;
  if (r && isUsableLabel(r.label)) s += 100;
  else if (r?.label === "yellow") s += 30;
  else return -1;
  s += p.verdict === "eligible" ? 50 : p.verdict === "review" ? 10 : -200;
  if (p.dims.location.state === "supported") s += 15;
  if (p.role === "incident") s += 5;
  return s;
}

/**
 * Evaluate pairings for the given clauses against candidate assets and pick a
 * proposed shot per sentence. Editor choices are preserved unless they became
 * ineligible.
 */
export function decideStory(storyId: string, onlySentenceIds?: string[]): PairingDecision[] {
  const rev = currentRevision(storyId);
  const rightsMap = refreshRights(storyId);
  const incs = list<Incident>("incidents", { story_id: storyId }).map((x) => x.data);
  const claims = list<Claim>("claims", { story_id: storyId }).filter((c) => c.meta.status === "current").map((c) => c.data);
  const assets = list<Asset>("assets", { story_id: storyId }).map((x) => x.data).filter((a) => a.kind !== "social-link");
  const created: PairingDecision[] = [];
  const used = new Set<string>();
  tx(() => {
    for (const s of rev.data.sentences) {
      if (onlySentenceIds && !onlySentenceIds.includes(s.id)) continue;
      const sClaims = claims.filter((c) => c.sentenceId === s.id);
      const incident = incs.find((i) => i.id === sClaims[0]?.incidentId) ?? incs[0] ?? null;
      const candidates = assets.filter((a) => !a.incidentId || !incident || a.incidentId === incident.id);
      const decisions: PairingDecision[] = [];
      for (const a of candidates) {
        const r = rightsMap.get(a.id);
        if (!r || r.label === "excluded" || r.label === "link-only") continue;
        const p = evaluatePairing({ id: newId("pd"), storyId, revisionId: rev.id, sentenceId: s.id, clauseId: sClaims[0]?.clauseId ?? `${s.id}.c0`, clauseText: s.text, claims: sClaims, incident, asset: a, model: modelFor(a) });
        decisions.push(p);
      }
      // Keep the top few per sentence (the evidence drawer shows alternatives).
      decisions.sort((x, y) => score(y, rightsMap.get(y.assetId)) - score(x, rightsMap.get(x.assetId)));
      // Retire previous non-stale pairings for this sentence (they are replaced by fresh evaluations)
      for (const old of list<PairingDecision>("pairing_decisions", { story_id: storyId }).filter((p) => p.data.sentenceId === s.id && !p.data.stale)) {
        const same = decisions.find((d) => d.assetId === old.data.assetId);
        const approval = list<ApprovalData>("editorial_approvals", { story_id: storyId, parent_id: old.id }).find((a) => a.data.status === "active");
        if (same && old.data.clauseText === same.clauseText && old.data.verdict === same.verdict && old.data.revisionId === rev.id) {
          // identical decision: keep the old id so approvals stay attached
          const i = decisions.indexOf(same);
          decisions[i] = old.data;
          continue;
        }
        update("pairing_decisions", old.id, { ...old.data, stale: true }, { status: "stale" });
        if (approval) update("editorial_approvals", approval.id, { ...approval.data, status: "invalidated", invalidatedReason: "Pairing re-evaluated" }, { status: "invalidated" });
      }
      const keep = decisions.slice(0, 6);
      for (const d of keep) {
        if (!get("pairing_decisions", d.id)) insert("pairing_decisions", d.id, d, { story_id: storyId, parent_id: d.assetId, key: s.id, status: d.verdict });
        created.push(d);
      }
      // Proposal for the sentence
      const existingChoice = list<ShotChoice>("shot_choices", { story_id: storyId }).find((c) => c.data.sentenceId === s.id);
      // Only fully eligible pairings are proposed automatically; "review" ones stay as alternatives for the editor.
      const usable = keep.filter((d) => d.verdict === "eligible" && (rightsMap.get(d.assetId)?.label === "green" || rightsMap.get(d.assetId)?.label === "blue"));
      // Prefer a visual not already proposed for an earlier line (variety), else the best one.
      const best = usable.find((d) => !used.has(d.assetId) && d.verdict === usable[0]?.verdict) ?? usable[0] ?? null;
      if (best) used.add(best.assetId);
      if (existingChoice?.data.chosenBy === "editor") {
        const still = keep.find((d) => d.assetId === existingChoice.data.assetId);
        update<ShotChoice>("shot_choices", existingChoice.id, { ...existingChoice.data, pairingId: still?.id ?? null, clauseId: sClaims[0]?.clauseId ?? `${s.id}.c0` });
      } else {
        const choice: ShotChoice = { sentenceId: s.id, clauseId: sClaims[0]?.clauseId ?? `${s.id}.c0`, assetId: best?.assetId ?? null, pairingId: best?.id ?? null, aspect: existingChoice?.data.aspect ?? "16:9", labelAnchor: existingChoice?.data.labelAnchor ?? "frame-bottom-left", chosenBy: "system" };
        upsert<ShotChoice>("shot_choices", existingChoice?.id ?? newId("sc"), choice, { story_id: storyId, key: s.id });
      }
    }
  });
  return created;
}

export async function reevaluateSentences(storyId: string, sentenceIds: string[]): Promise<PairingDecision[]> {
  if (!sentenceIds.length) return [];
  // Re-evaluate the SAME assets that were paired before (keep the photo, change the words).
  const rev = currentRevision(storyId);
  const rightsMap = refreshRights(storyId);
  const incs = list<Incident>("incidents", { story_id: storyId }).map((x) => x.data);
  const claims = list<Claim>("claims", { story_id: storyId }).filter((c) => c.meta.status === "current").map((c) => c.data);
  const out: PairingDecision[] = [];
  tx(() => {
    for (const sid of sentenceIds) {
      const s = rev.data.sentences.find((x) => x.id === sid);
      if (!s) continue;
      const sClaims = claims.filter((c) => c.sentenceId === sid);
      const incident = incs.find((i) => i.id === sClaims[0]?.incidentId) ?? incs[0] ?? null;
      const prevAssets = [...new Set(list<PairingDecision>("pairing_decisions", { story_id: storyId }).filter((p) => p.data.sentenceId === sid).map((p) => p.data.assetId))];
      const choice = list<ShotChoice>("shot_choices", { story_id: storyId }).find((c) => c.data.sentenceId === sid);
      for (const aid of prevAssets) {
        const a = get<Asset>("assets", aid)?.data;
        if (!a) continue;
        const r = rightsMap.get(aid);
        if (!r || r.label === "excluded" || r.label === "link-only") continue;
        const p = evaluatePairing({ id: newId("pd"), storyId, revisionId: rev.id, sentenceId: sid, clauseId: sClaims[0]?.clauseId ?? `${sid}.c0`, clauseText: s.text, claims: sClaims, incident, asset: a, model: modelFor(a) });
        insert("pairing_decisions", p.id, p, { story_id: storyId, parent_id: aid, key: sid, status: p.verdict });
        out.push(p);
        if (choice && choice.data.assetId === aid) update<ShotChoice>("shot_choices", choice.id, { ...choice.data, pairingId: p.id, clauseId: p.clauseId });
      }
    }
  });
  return out;
}

export function approve(storyId: string, pairingId: string, editor: string, rationale: string | null, clientRevisionId: string | null): ApprovalData {
  const p = get<PairingDecision>("pairing_decisions", pairingId);
  if (!p || p.meta.story_id !== storyId) throw new Error("Pairing not found");
  const rev = currentRevision(storyId);
  if (clientRevisionId && clientRevisionId !== rev.id) throw new Error("The script changed since this page loaded. Reload to see the current line before approving.");
  if (p.data.stale || p.data.revisionId !== rev.id) throw new Error("This pairing belongs to an earlier script revision.");
  if (p.data.verdict === "ineligible") throw new Error("Ineligible pairings cannot be approved.");
  const r = get<RightsDecision>("rights_decisions", `rd_${p.data.assetId}`)?.data;
  if (!r || r.label === "excluded" || r.label === "hold" || r.label === "link-only") throw new Error(`Rights do not allow approval: ${r?.reason ?? "no rights decision"}`);
  if (r.label === "yellow" && !rationale?.trim()) throw new Error("A possible-fair-use item needs a written editorial rationale.");
  if (p.data.verdict === "review" && !rationale?.trim()) throw new Error("This pairing needs review: record what you confirmed.");
  return tx(() => {
    for (const a of list<ApprovalData>("editorial_approvals", { story_id: storyId }).filter((x) => x.data.sentenceId === p.data.sentenceId && x.data.status === "active"))
      update("editorial_approvals", a.id, { ...a.data, status: "invalidated", invalidatedReason: "Superseded by a newer approval" }, { status: "invalidated" });
    const id = newId("apr");
    const data: ApprovalData = { id, pairingId, revisionId: rev.id, assetId: p.data.assetId, sentenceId: p.data.sentenceId, status: "active", approvedBy: editor, approvedAt: new Date().toISOString(), rationale: rationale?.trim() || null, invalidatedReason: null };
    insert("editorial_approvals", id, data, { story_id: storyId, parent_id: pairingId, status: "active" });
    const choice = list<ShotChoice>("shot_choices", { story_id: storyId }).find((c) => c.data.sentenceId === p.data.sentenceId);
    if (choice) update<ShotChoice>("shot_choices", choice.id, { ...choice.data, assetId: p.data.assetId, pairingId, chosenBy: "editor" });
    audit(storyId, "shot.approved", { pairingId, editor, rationale });
    return data;
  });
}

export function revokeApproval(storyId: string, approvalId: string, editor: string) {
  const a = get<ApprovalData>("editorial_approvals", approvalId);
  if (!a || a.meta.story_id !== storyId) throw new Error("Approval not found");
  update("editorial_approvals", approvalId, { ...a.data, status: "invalidated", invalidatedReason: `Revoked by ${editor}` }, { status: "invalidated" });
}

export function chooseShot(storyId: string, sentenceId: string, assetId: string, settings: Partial<Pick<ShotChoice, "aspect" | "labelAnchor">>) {
  const choice = list<ShotChoice>("shot_choices", { story_id: storyId }).find((c) => c.data.sentenceId === sentenceId);
  const p = list<PairingDecision>("pairing_decisions", { story_id: storyId }).find((x) => x.data.sentenceId === sentenceId && x.data.assetId === assetId && !x.data.stale);
  const data: ShotChoice = { sentenceId, clauseId: p?.data.clauseId ?? `${sentenceId}.c0`, assetId, pairingId: p?.id ?? null, aspect: settings.aspect ?? choice?.data.aspect ?? "16:9", labelAnchor: settings.labelAnchor ?? choice?.data.labelAnchor ?? "frame-bottom-left", chosenBy: "editor" };
  upsert<ShotChoice>("shot_choices", choice?.id ?? newId("sc"), data, { story_id: storyId, key: sentenceId });
}

export function setShotSettings(storyId: string, sentenceId: string, settings: Partial<Pick<ShotChoice, "aspect" | "labelAnchor">>) {
  const choice = list<ShotChoice>("shot_choices", { story_id: storyId }).find((c) => c.data.sentenceId === sentenceId);
  if (!choice) throw new Error("No shot for this line");
  update<ShotChoice>("shot_choices", choice.id, { ...choice.data, ...settings });
}
