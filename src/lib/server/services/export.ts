import "server-only";
import { audit, get, insert, list, newId } from "../db";
import { gateExport, type CaptionEditionView, type ExportLine, type ShotCandidate } from "@/lib/domain/export";
import { RIGHTS_DISCLAIMER } from "@/lib/domain/rights";
import { describeTime } from "@/lib/domain/time";
import { resolveTag } from "@/lib/domain/languages";
import type { Asset, Claim, PairingDecision } from "@/lib/domain/types";
import { grantForAsset } from "./decide";
import { getEdition } from "./editions";
import { config } from "../config";
import { currentRevision, getStory, type ApprovalData, type ShotChoice } from "./store";

export interface ExportRequest {
  channels: string[];
  includeReviewedYellow: boolean;
  receiverPreservesOverlays: boolean;
  editionTags: string[];
  clientRevisionId: string | null;
}

export interface ExportResult {
  id: string;
  ok: boolean;
  createdAt: string;
  revisionId: string;
  revisionNo: number;
  fatal: string[];
  lines: ExportLine[];
  blocked: Array<{ order: number; assetId: string; sentenceId: string | null; reasons: string[]; sentence: string | null }>;
  missingLines: Array<{ order: number; sentenceId: string; sentence: string }>;
  subtitles: Record<string, { srt: string | null; vtt: string | null; blockedReason: string | null; dir: "ltr" | "rtl" }>;
  files: { shotList: string; manifest: string; credits: string };
}

export function runExport(storyId: string, req: ExportRequest): ExportResult {
  const story = getStory(storyId);
  if (!story) throw new Error("Story not found");
  const rev = currentRevision(storyId);
  const choices = list<ShotChoice>("shot_choices", { story_id: storyId }).map((c) => c.data);
  const order = new Map(rev.data.sentences.map((s) => [s.id, s.index]));
  const editionViews = new Map(req.editionTags.map((t) => [t, getEdition(storyId, t)]));
  const claims = new Map(list<Claim>("claims", { story_id: storyId }).map((c) => [c.id, c.data.version]));

  const shots: ShotCandidate[] = [];
  const missingLines: ExportResult["missingLines"] = [];
  for (const s of rev.data.sentences) {
    const ch = choices.find((c) => c.sentenceId === s.id);
    if (!ch?.assetId) {
      missingLines.push({ order: s.index + 1, sentenceId: s.id, sentence: s.text });
      continue;
    }
    const asset = get<Asset>("assets", ch.assetId)?.data;
    if (!asset) continue;
    // Always re-read the CURRENT pairing for this asset+sentence (never trust the client's view).
    const pairing =
      (ch.pairingId ? get<PairingDecision>("pairing_decisions", ch.pairingId)?.data : null) ??
      list<PairingDecision>("pairing_decisions", { story_id: storyId }).map((p) => p.data).find((p) => p.sentenceId === s.id && p.assetId === asset.id && !p.stale) ??
      null;
    const approval = pairing ? list<ApprovalData>("editorial_approvals", { story_id: storyId, parent_id: pairing.id }).map((a) => a.data).find((a) => a.status === "active") ?? null : null;
    const captions: CaptionEditionView[] = [];
    for (const [tag, v] of editionViews) {
      const item = v?.items.find((i) => (i as unknown as { itemId: string }).itemId === `caption:${s.id}`);
      if (!v || v.edition.status === "unavailable" || !item) {
        captions.push({ tag, text: "", status: "unavailable", claimVersionOk: false });
        continue;
      }
      const claimOk = item.claimId ? claims.get(item.claimId) === item.claimVersion : true;
      captions.push({ tag, text: item.text, status: item.stale ? "stale" : item.status, claimVersionOk: claimOk && !item.stale });
    }
    shots.push({ order: (order.get(s.id) ?? 0) + 1, asset, pairing, approval, grant: grantForAsset(storyId, asset.id), settings: { aspect: ch.aspect, labelAnchor: ch.labelAnchor }, captions });
  }

  const gate = gateExport(shots, {
    storyId,
    currentRevisionId: rev.id,
    clientRevisionId: req.clientRevisionId,
    channels: req.channels,
    includeReviewedYellow: req.includeReviewedYellow,
    receiverPreservesOverlays: req.receiverPreservesOverlays,
    requireEditionTags: req.editionTags,
    now: new Date(),
  });

  // Release blocker self-check: nothing excluded/stale/unapproved may sit in a playable field.
  for (const l of gate.lines) {
    if (l.mediaUrl && !(l.rights.label === "green" || l.rights.label === "blue" || (l.rights.label === "yellow" && req.includeReviewedYellow))) throw new Error(`Release blocker: ${l.assetId} would export with rights label ${l.rights.label}`);
  }

  const subtitles: ExportResult["subtitles"] = {};
  for (const [tag, v] of editionViews) {
    const dir = resolveTag(tag)?.script.dir ?? "ltr";
    if (!v || v.edition.status === "unavailable") {
      subtitles[tag] = { srt: null, vtt: null, blockedReason: "No edition in this language.", dir };
      continue;
    }
    const subs = rev.data.sentences.map((s) => v.items.find((i) => (i as unknown as { itemId: string }).itemId === `subtitle:${s.id}`));
    const stale = subs.filter((x) => !x || x.stale);
    const failing = subs.filter((x) => x && x.checks.some((c) => c.ok === false));
    if (stale.length) subtitles[tag] = { srt: null, vtt: null, blockedReason: `${stale.length} subtitle line(s) are stale or missing: their source claim changed after translation (e.g. a corrected figure). Regenerate and re-review.`, dir };
    else if (failing.length) subtitles[tag] = { srt: null, vtt: null, blockedReason: `${failing.length} subtitle line(s) fail automatic accuracy checks.`, dir };
    else {
      const lines = subs.map((x) => x!.text);
      subtitles[tag] = { srt: toSrt(lines, dir), vtt: toVtt(lines, tag, dir), blockedReason: null, dir };
    }
  }

  const id = newId("exp");
  const createdAt = new Date().toISOString();
  const blocked = gate.blocked.map((b) => ({ ...b, sentence: rev.data.sentences.find((s) => s.id === b.sentenceId)?.text ?? null }));
  const manifest = {
    schema: "shotdesk.export/1",
    exportId: id,
    createdAt,
    newsroom: config.newsroom(),
    story: { id: storyId, title: story.data.title, mode: story.data.mode, scriptLanguage: story.data.scriptLanguage },
    scriptRevision: { id: rev.id, no: rev.data.no },
    editions: req.editionTags.map((t) => ({ tag: t, status: editionViews.get(t)?.edition.status ?? "unavailable", revisionId: editionViews.get(t)?.edition.revisionId ?? null })),
    channels: req.channels,
    disclaimer: RIGHTS_DISCLAIMER,
    shots: gate.lines.map((l) => ({
      order: l.order,
      sentenceId: l.sentenceId,
      narration: rev.data.sentences.find((s) => s.id === l.sentenceId)?.text ?? null,
      role: l.role,
      media: l.mediaUrl, // only cleared assets ever reach this field
      source: l.sourceUrl,
      rights: { label: l.rights.label, code: l.rights.code, reason: l.rights.reason, conditions: l.rights.conditions, policyVersion: l.rights.policyVersion },
      caption: l.caption,
      requiredOverlay: l.requiredOverlay,
      credit: l.credit,
      editionCaptions: l.captions.map((c) => ({ tag: c.tag, text: c.text, status: c.status })),
      approval: { by: l.approvedBy, at: l.approvedAt },
      timing: l.timing,
    })),
    blocked: blocked.map((b) => ({ order: b.order, assetId: b.assetId, sentenceId: b.sentenceId, reasons: b.reasons })),
    emptySlots: missingLines,
    // Social references are listed as links only, never as media.
    socialReferences: list<Asset>("assets", { story_id: storyId })
      .map((a) => a.data)
      .filter((a) => a.kind === "social-link")
      .map((a) => ({ url: a.sourceUrl, platform: a.flags.socialPlatform ?? null, credit: a.creator ?? null })),
  };

  const shotList = [
    `SHOT LIST — ${story.data.title}`,
    `${config.newsroom()} · Script revision ${rev.data.no} · Exported ${createdAt}`,
    `Channels: ${req.channels.join(", ")}`,
    RIGHTS_DISCLAIMER,
    "",
    ...gate.lines.flatMap((l) => {
      const a = get<Asset>("assets", l.assetId)?.data;
      return [
        `#${l.order}  [${l.role.toUpperCase()}]  ${rev.data.sentences.find((s) => s.id === l.sentenceId)?.text ?? ""}`,
        `    Visual: ${a?.title ?? l.assetId}`,
        `    Source: ${l.sourceUrl}`,
        `    Rights: ${l.rights.label.toUpperCase()} — ${l.rights.reason}`,
        `    Caption: ${l.caption}`,
        l.requiredOverlay ? `    REQUIRED ON-SCREEN LABEL: ${l.requiredOverlay}` : null,
        `    Credit: ${l.credit ?? "—"}`,
        `    Posted: ${describeTime(a?.postedAt)} · Captured: ${describeTime(a?.captureAt)}`,
        `    Approved by ${l.approvedBy} at ${l.approvedAt} · Timing: not assigned`,
        "",
      ].filter((x): x is string => x !== null);
    }),
    missingLines.length ? "EMPTY SLOTS (no eligible visual):" : "",
    ...missingLines.map((m) => `#${m.order}  ${m.sentence}`),
    blocked.length ? "\nBLOCKED:" : "",
    ...blocked.map((b) => `#${b.order}  ${b.sentence ?? ""}\n    ${b.reasons.join("\n    ")}`),
  ].join("\n");

  const credits = [
    `CREDITS — ${story.data.title} (revision ${rev.data.no})`,
    "",
    ...gate.lines.filter((l) => l.credit).map((l) => `Shot ${l.order}: ${l.credit}`),
    "",
    "Social references (link only, not used as media):",
    ...manifest.socialReferences.map((s) => `- ${s.platform ?? "Social"}: ${s.url}`),
    "",
    RIGHTS_DISCLAIMER,
  ].join("\n");

  const result: ExportResult = {
    id,
    ok: gate.fatal.length === 0,
    createdAt,
    revisionId: rev.id,
    revisionNo: rev.data.no,
    fatal: gate.fatal,
    lines: gate.lines,
    blocked,
    missingLines,
    subtitles,
    files: { shotList, manifest: JSON.stringify(manifest, null, 2), credits },
  };
  insert("export_manifests", id, result, { story_id: storyId, status: result.ok ? "ok" : "blocked" });
  audit(storyId, "export.run", { id, included: gate.lines.length, blocked: blocked.length, fatal: gate.fatal.length });
  return result;
}

function ts(i: number, ms = false): string {
  // Placeholder timing: 4 s per line (editor has not assigned timing; manifest timing stays null).
  const total = i * 4000;
  const h = String(Math.floor(total / 3600000)).padStart(2, "0");
  const m = String(Math.floor((total % 3600000) / 60000)).padStart(2, "0");
  const s = String(Math.floor((total % 60000) / 1000)).padStart(2, "0");
  return `${h}:${m}:${s}${ms ? "." : ","}000`;
}
function toSrt(lines: string[], dir: "ltr" | "rtl"): string {
  const RLE = dir === "rtl" ? "‫" : "";
  const PDF = dir === "rtl" ? "‬" : "";
  return lines.map((l, i) => `${i + 1}\n${ts(i)} --> ${ts(i + 1)}\n${RLE}${l}${PDF}\n`).join("\n");
}
function toVtt(lines: string[], tag: string, dir: "ltr" | "rtl"): string {
  return `WEBVTT\nLanguage: ${tag}\n\nNOTE Placeholder timings (4 s per line). Direction: ${dir}\n\n${lines.map((l, i) => `${i + 1}\n${ts(i, true)} --> ${ts(i + 1, true)}${dir === "rtl" ? " align:right" : ""}\n${l}\n`).join("\n")}`;
}
