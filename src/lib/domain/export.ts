// Export gate. Runs on the server at export time against CURRENT state, so a
// stale browser tab showing an old approval cannot export anything that is no
// longer eligible. Any hard-excluded, stale or unapproved item in a playable
// media field is a release blocker.

import { decideRights, type GrantView, type UseContext } from "./rights";
import type { Asset, PairingDecision, RightsDecision } from "./types";

export type Aspect = "16:9" | "9:16" | "1:1";
export type LabelAnchor = "frame-bottom-left" | "safe-center";

export interface ShotSettings {
  aspect: Aspect;
  labelAnchor: LabelAnchor;
}

export interface ApprovalView {
  id: string;
  pairingId: string;
  revisionId: string;
  assetId: string;
  status: "active" | "invalidated";
  approvedBy: string;
  approvedAt: string;
  rationale: string | null;
}

export interface CaptionEditionView {
  tag: string;
  text: string;
  status: "machine-draft" | "awaiting-review" | "reviewed" | "human-authored" | "unavailable" | "stale";
  claimVersionOk: boolean;
}

export interface ShotCandidate {
  order: number;
  asset: Asset;
  pairing: PairingDecision | null;
  approval: ApprovalView | null;
  grant: GrantView | null;
  settings: ShotSettings;
  captions: CaptionEditionView[];
}

export interface ExportOptions {
  storyId: string;
  currentRevisionId: string;
  /** Revision the client believed was current (stale-tab check) */
  clientRevisionId: string | null;
  channels: string[];
  includeReviewedYellow: boolean;
  /** Can the receiving editor preserve on-screen labels? */
  receiverPreservesOverlays: boolean;
  /** Edition captions are required for these tags */
  requireEditionTags: string[];
  now: Date;
}

export interface ExportLine {
  order: number;
  assetId: string;
  sentenceId: string;
  revisionId: string;
  role: "incident" | "context" | "text-card";
  mediaUrl: string | null; // playable media field — only cleared assets
  sourceUrl: string;
  rights: RightsDecision;
  caption: string;
  requiredOverlay: string | null;
  credit: string | null;
  captions: CaptionEditionView[];
  approvedBy: string;
  approvedAt: string;
  timing: { in: number | null; out: number | null };
}

export interface ExportBlock {
  order: number;
  assetId: string;
  sentenceId: string | null;
  reasons: string[];
}

/** Fraction of the 16:9 frame width that survives a centred crop. */
function cropWindow(aspect: Aspect): [number, number] {
  if (aspect === "16:9") return [0, 1];
  const keep = aspect === "9:16" ? 9 / 16 / (16 / 9) : 9 / 16; // 9:16 keeps ~31.6% width; 1:1 keeps 56.25%
  return [(1 - keep) / 2, (1 + keep) / 2];
}

/** Would a label anchored this way survive the crop? */
export function labelSurvivesCrop(aspect: Aspect, anchor: LabelAnchor): boolean {
  const [a, b] = cropWindow(aspect);
  const labelSpan: [number, number] = anchor === "safe-center" ? [0.4, 0.6] : [0.04, 0.3];
  return labelSpan[0] >= a && labelSpan[1] <= b;
}

export function gateExport(shots: ShotCandidate[], o: ExportOptions): { lines: ExportLine[]; blocked: ExportBlock[]; fatal: string[] } {
  const fatal: string[] = [];
  if (o.clientRevisionId && o.clientRevisionId !== o.currentRevisionId) {
    fatal.push(`The script changed since this page was loaded (your view: ${o.clientRevisionId}, current: ${o.currentRevisionId}). Reload and re-approve affected shots.`);
  }
  const lines: ExportLine[] = [];
  const blocked: ExportBlock[] = [];

  for (const s of shots) {
    const reasons: string[] = [];
    const modified = s.settings.aspect !== "16:9";
    const use: UseContext = { channels: o.channels, modified };
    const rights = decideRights(s.asset, use, s.grant);

    if (rights.label === "link-only") reasons.push("Social reference: link only. Never placed in a playable-media field.");
    else if (rights.label === "excluded" || rights.label === "hold") reasons.push(`Rights: ${rights.reason}`);
    else if (rights.label === "yellow" && !(o.includeReviewedYellow && s.approval?.rationale)) reasons.push("Possible fair use: kept out of the default export (needs a recorded review rationale and explicit inclusion).");
    if (rights.code === "cc-by-sa" && modified) reasons.push("CC BY-SA image would be cropped (an adaptation). Export at 16:9 unmodified, or get a share-alike sign-off.");

    if (!s.pairing) reasons.push("No sentence pairing.");
    else {
      if (s.pairing.stale || s.pairing.revisionId !== o.currentRevisionId) reasons.push("Pairing was decided for an earlier script revision; re-evaluate against the current line.");
      if (s.pairing.verdict === "ineligible") reasons.push(`Pairing ineligible: ${s.pairing.reasons.join(" ")}`);
      else if (s.pairing.verdict === "review" && !s.approval) reasons.push("Pairing needs editor review.");
    }
    if (!s.approval || s.approval.status !== "active") reasons.push("No current editor approval.");
    else if (s.pairing && (s.approval.pairingId !== s.pairing.id || s.approval.revisionId !== o.currentRevisionId)) reasons.push("Editor approval belongs to an earlier revision or pairing (stale approval).");

    const label = s.pairing?.requiredLabel ?? null;
    if (label) {
      if (!labelSurvivesCrop(s.settings.aspect, s.settings.labelAnchor)) reasons.push(`Required on-screen label “${label}” would be cut off in the ${s.settings.aspect} crop. Move the label into the crop-safe area.`);
      if (!o.receiverPreservesOverlays) reasons.push(`The receiving editor cannot preserve the required “${label}” label.`);
    }
    for (const tag of o.requireEditionTags) {
      const c = s.captions.find((x) => x.tag === tag);
      if (!c || c.status === "unavailable") reasons.push(`No ${tag} caption for this shot.`);
      else if (c.status === "stale" || !c.claimVersionOk) reasons.push(`${tag} caption is stale: its source claim changed after translation.`);
      else if (c.status === "machine-draft") reasons.push(`${tag} caption is an unchecked machine draft.`);
    }

    if (reasons.length || fatal.length) {
      blocked.push({ order: s.order, assetId: s.asset.id, sentenceId: s.pairing?.sentenceId ?? null, reasons: [...fatal, ...reasons] });
      continue;
    }
    lines.push({
      order: s.order,
      assetId: s.asset.id,
      sentenceId: s.pairing!.sentenceId,
      revisionId: o.currentRevisionId,
      role: s.asset.kind === "text-card" ? "text-card" : s.pairing!.role,
      mediaUrl: s.asset.kind === "text-card" ? null : s.asset.mediaUrl,
      sourceUrl: s.asset.sourceUrl,
      rights,
      caption: s.pairing!.caption,
      requiredOverlay: label,
      credit: rights.credit,
      captions: s.captions,
      approvedBy: s.approval!.approvedBy,
      approvedAt: s.approval!.approvedAt,
      timing: { in: null, out: null },
    });
  }
  return { lines, blocked, fatal };
}
