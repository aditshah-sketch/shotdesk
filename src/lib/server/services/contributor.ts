import "server-only";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { audit, findOne, get, insert, list, newId, tx, update, UPLOAD_DIR } from "../db";
import { config } from "../config";
import { decideStory } from "./decide";
import { UNKNOWN_TIME, parseSourceTime } from "@/lib/domain/time";
import type { Asset, PairingDecision } from "@/lib/domain/types";
import { currentRevision, getStory, type AssignmentData, type GrantData } from "./store";

// Missing-shot assignments. The editor drafts the request and creates a
// private, expiring, single-use link that THEY send. ShotDesk never contacts
// anyone automatically. Tokens are stored only as SHA-256 digests.

export const ALL_CHANNELS = ["website", "broadcast", "social-video"] as const;
const MAX_UPLOAD = 15 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/heic"]);

export function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function draftAssignment(storyId: string, sentenceId: string, input: { gap: string; proposedUse: string; channels: string[]; creditSuggestion: string; contributorName: string; contributorLanguage: string; demo?: boolean }): string {
  const rev = currentRevision(storyId);
  const s = rev.data.sentences.find((x) => x.id === sentenceId);
  if (!s) throw new Error("Sentence not found in the current revision");
  const channels = input.channels.filter((c) => (ALL_CHANNELS as readonly string[]).includes(c));
  if (!channels.length) throw new Error("Choose at least one channel");
  const id = newId("asg");
  insert<AssignmentData>(
    "assignments",
    id,
    {
      storyId,
      sentenceId,
      revisionId: rev.id,
      sentenceSnapshot: s.text,
      clauseText: s.text,
      gap: input.gap.slice(0, 500),
      proposedUse: input.proposedUse.slice(0, 500),
      channels,
      creditSuggestion: input.creditSuggestion.slice(0, 120),
      contributorName: input.contributorName.slice(0, 120),
      contributorLanguage: input.contributorLanguage,
      newsroom: config.newsroom(),
      status: "draft",
      tokenDigest: null,
      expiresAt: null,
      consumedAt: null,
      createdAt: new Date().toISOString(),
      demo: !!input.demo,
      response: null,
      review: null,
    },
    { story_id: storyId, parent_id: sentenceId, status: "draft" },
  );
  audit(storyId, "assignment.drafted", { id, sentenceId });
  return id;
}

/** Create the private link. Returns the raw token ONCE; only its digest is stored. */
export function createLink(storyId: string, assignmentId: string, days = 3): { token: string; expiresAt: string } {
  const a = get<AssignmentData>("assignments", assignmentId);
  if (!a || a.data.storyId !== storyId) throw new Error("Assignment not found");
  if (!["draft", "link-created"].includes(a.data.status)) throw new Error(`Assignment is ${a.data.status}`);
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + Math.max(1, Math.min(14, days)) * 86_400_000).toISOString();
  update<AssignmentData>("assignments", assignmentId, { ...a.data, status: "link-created", tokenDigest: digest(token), expiresAt }, { key: digest(token), status: "link-created" });
  audit(storyId, "assignment.link-created", { assignmentId, expiresAt });
  return { token, expiresAt };
}

export function withdrawAssignment(storyId: string, assignmentId: string) {
  const a = get<AssignmentData>("assignments", assignmentId);
  if (!a || a.data.storyId !== storyId) throw new Error("Assignment not found");
  update<AssignmentData>("assignments", assignmentId, { ...a.data, status: "withdrawn" }, { status: "withdrawn", key: null });
}

export type TokenState = { ok: true; assignment: AssignmentData & { id: string }; currentSentence: string | null } | { ok: false; reason: "invalid" | "expired" | "used" | "withdrawn" };

export function resolveToken(token: string): TokenState {
  if (!token || token.length < 20 || token.length > 100) return { ok: false, reason: "invalid" };
  const a = findOne<AssignmentData>("assignments", { key: digest(token) });
  if (!a) {
    // A withdrawn assignment drops its key; consumed ones keep it.
    return { ok: false, reason: "invalid" };
  }
  if (a.data.status === "withdrawn") return { ok: false, reason: "withdrawn" };
  if (a.data.consumedAt) return { ok: false, reason: "used" };
  if (!a.data.expiresAt || Date.parse(a.data.expiresAt) <= Date.now()) return { ok: false, reason: "expired" };
  const rev = currentRevision(a.data.storyId);
  const cur = rev.data.sentences.find((s) => s.id === a.data.sentenceId)?.text ?? null;
  return { ok: true, assignment: { ...a.data, id: a.id }, currentSentence: cur };
}

export interface ContributorSubmission {
  kind: "upload" | "correction-only" | "decline" | "contact";
  idempotencyKey: string;
  correction?: string | null;
  authorship?: string | null;
  captureDetails?: string | null;
  uncertainty?: string | null;
  thirdParty?: string | null;
  credit?: string | null;
  channels?: string[];
  geography?: string;
  expiresAt?: string | null;
  allowEdits?: boolean;
  consent?: boolean;
  consentLanguage: string;
  file?: { name: string; type: string; bytes: Uint8Array } | null;
}

/** Retry-safe: the same idempotency key returns the same result; the token is single-use. */
export function submitContribution(token: string, sub: ContributorSubmission): { ok: true; assignmentId: string; duplicate: boolean } | { ok: false; error: string } {
  const idem = sub.idempotencyKey?.slice(0, 80);
  if (!idem || idem.length < 8) return { ok: false, error: "Missing submission key" };
  const prior = findOne<GrantData & { assignmentId: string }>("contributor_grants", { key: `idem:${idem}` }) ?? findOne<{ assignmentId: string }>("audit_log", { key: `submit:${idem}` });
  if (prior) return { ok: true, assignmentId: (prior.data as { assignmentId: string }).assignmentId, duplicate: true };
  const st = resolveToken(token);
  if (!st.ok) return { ok: false, error: st.reason === "used" ? "This request has already been answered." : st.reason === "expired" ? "This request has expired." : st.reason === "withdrawn" ? "This request was withdrawn by the newsroom." : "This link is not valid." };
  const a = st.assignment;
  if (sub.kind === "upload") {
    if (!sub.file || !sub.file.bytes.byteLength) return { ok: false, error: "Choose a photo to upload." };
    if (sub.file.bytes.byteLength > MAX_UPLOAD) return { ok: false, error: "The file is larger than 15 MB." };
    if (!ALLOWED_MIME.has(sub.file.type) || !looksLikeImage(sub.file.bytes)) return { ok: false, error: "Only JPEG, PNG, WebP or HEIC photos are accepted." };
    if (!sub.consent) return { ok: false, error: "Please confirm the permission terms." };
    const channels = (sub.channels ?? []).filter((c) => (ALL_CHANNELS as readonly string[]).includes(c));
    if (!channels.length) return { ok: false, error: "Choose at least one place where it may appear." };
  }
  const scopeDiffers = st.currentSentence !== a.sentenceSnapshot;
  let uploadId: string | null = null;
  return tx(() => {
    if (sub.kind === "upload" && sub.file) {
      uploadId = newId("upl");
      // Private storage in the database (never under /public), random id; original
      // metadata is kept private and the bytes are served only to signed-in editors.
      insert("private_uploads", uploadId, { b64: Buffer.from(sub.file.bytes).toString("base64") }, { story_id: a.storyId, parent_id: a.id });
    }
    const channels = (sub.channels ?? []).filter((c) => (ALL_CHANNELS as readonly string[]).includes(c));
    const consentText =
      sub.kind === "upload"
        ? `I allow ${a.newsroom} to use my photo with the story sentence “${a.sentenceSnapshot}” on ${channels.join(", ")} in ${sub.geography || "all territories"}${sub.expiresAt ? ` until ${sub.expiresAt}` : ""}, credited as “${sub.credit?.trim() || "no name"}”${sub.allowEdits ? ", with crops and captions allowed" : ", without crops or edits"}. This permission is for this story only.`
        : "";
    const response: NonNullable<AssignmentData["response"]> = {
      kind: sub.kind,
      correction: sub.correction?.slice(0, 1000) || null,
      authorship: sub.authorship?.slice(0, 200) || null,
      captureDetails: sub.captureDetails?.slice(0, 500) || null,
      uncertainty: sub.uncertainty?.slice(0, 500) || null,
      thirdParty: sub.thirdParty?.slice(0, 500) || null,
      credit: sub.credit?.slice(0, 120) || null,
      channels,
      geography: sub.geography?.slice(0, 120) || "all territories",
      expiresAt: sub.expiresAt && !Number.isNaN(Date.parse(sub.expiresAt)) ? new Date(sub.expiresAt).toISOString() : null,
      allowEdits: !!sub.allowEdits,
      consentText,
      consentLanguage: sub.consentLanguage,
      uploadId,
      uploadName: sub.file?.name.slice(0, 120) ?? null,
      uploadMime: sub.file?.type ?? null,
      receivedAt: new Date().toISOString(),
      scopeDiffers,
    };
    const status: AssignmentData["status"] = sub.kind === "decline" ? "declined" : sub.kind === "contact" ? "contact-requested" : "responded";
    const fresh = get<AssignmentData>("assignments", a.id)!;
    if (fresh.data.consumedAt) throw new Error("Already answered");
    update<AssignmentData>("assignments", a.id, { ...fresh.data, status, consumedAt: new Date().toISOString(), response }, { status });
    insert("audit_log", newId("aud"), { action: "contribution.submitted", assignmentId: a.id, kind: sub.kind }, { story_id: a.storyId, key: `submit:${idem}` });
    return { ok: true as const, assignmentId: a.id, duplicate: false };
  });
}

function looksLikeImage(b: Uint8Array): boolean {
  const h = Buffer.from(b.slice(0, 12));
  return (
    (h[0] === 0xff && h[1] === 0xd8) || // JPEG
    h.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) || // PNG
    (h.subarray(0, 4).toString() === "RIFF" && h.subarray(8, 12).toString() === "WEBP") ||
    h.subarray(4, 12).toString().startsWith("ftyphei") ||
    h.subarray(4, 12).toString().startsWith("ftypmif")
  );
}

/** Editor review: accept creates a private contributor asset + scoped grant; rejection keeps nothing usable. */
export function reviewContribution(storyId: string, assignmentId: string, decision: "accepted" | "rejected", editor: string, note: string | null, applyCaption: string | null) {
  const a = get<AssignmentData>("assignments", assignmentId);
  if (!a || a.data.storyId !== storyId) throw new Error("Assignment not found");
  if (!a.data.response) throw new Error("No contributor response to review");
  return tx(() => {
    let grantId: string | null = null;
    let assetId: string | null = null;
    const r = a.data.response!;
    if (decision === "accepted" && r.kind === "upload" && r.uploadId) {
      assetId = newId("ast");
      const asset: Asset = {
        id: assetId,
        storyId,
        incidentId: null,
        searchRunId: null,
        mode: getStory(storyId)!.data.mode,
        provider: "contributor",
        lane: "incident",
        kind: "image",
        sourceUrl: `contributor:${assignmentId}`,
        mediaUrl: `/api/stories/${storyId}/uploads/${r.uploadId}`,
        previewUrl: `/api/stories/${storyId}/uploads/${r.uploadId}`,
        title: `Contributor photo for: ${a.data.sentenceSnapshot.slice(0, 80)}`,
        description: r.correction ? `Contributor's account: ${r.correction}` : (r.captureDetails ?? null),
        visibleContent: null,
        viewerImpression: null,
        creator: r.credit || "Contributor (credit withheld at their request)",
        uploader: "contributor",
        rightsHolder: r.credit || "Contributor",
        publisher: null,
        sourceFamily: `contributor:${assignmentId}`,
        license: { code: null, name: "Story-scoped contributor permission", version: null, url: null, attributionRequired: !!r.credit, terms: r.consentText },
        postedAt: parseSourceTime(r.receivedAt, "Received via private assignment"),
        captureAt: r.captureDetails ? { ...UNKNOWN_TIME(`Contributor stated: “${r.captureDetails}” (self-reported)`) } : UNKNOWN_TIME("Not stated"),
        earliestSeen: null,
        retrievedAt: r.receivedAt,
        originalLanguage: r.consentLanguage,
        categories: [],
        flags: {},
        excerpt: r.authorship,
        evidenceIds: [],
        matchedQuery: null,
      };
      insert<Asset>("assets", assetId, asset, { story_id: storyId, key: "incident", mode: asset.mode, status: "contributor" });
      grantId = newId("grt");
      const g: GrantData = {
        id: grantId,
        status: "active",
        channels: r.channels,
        geography: r.geography,
        expiresAt: r.expiresAt,
        allowEdits: r.allowEdits,
        credit: r.credit || "Contributor",
        storyId,
        consentText: r.consentText,
        assignmentId,
        assetId,
        revisionId: a.data.revisionId,
        sentenceSnapshot: a.data.sentenceSnapshot,
        consentLanguage: r.consentLanguage,
        media: ["still image"],
        createdAt: new Date().toISOString(),
        withdrawnAt: null,
      };
      insert<GrantData>("contributor_grants", grantId, g, { story_id: storyId, parent_id: assignmentId, key: `grant:${assignmentId}`, status: "active" });
    }
    update<AssignmentData>("assignments", assignmentId, { ...a.data, status: decision, review: { decision, by: editor, at: new Date().toISOString(), note, appliedCaption: applyCaption } }, { status: decision });
    audit(storyId, "contribution.reviewed", { assignmentId, decision, editor, grantId });
    return { grantId, assetId };
  });
}

export function afterReview(storyId: string, sentenceId: string) {
  decideStory(storyId, [sentenceId]);
}

export function withdrawGrant(storyId: string, grantId: string, reason: string) {
  const g = get<GrantData>("contributor_grants", grantId);
  if (!g || g.data.storyId !== storyId) throw new Error("Grant not found");
  update<GrantData>("contributor_grants", grantId, { ...g.data, status: "withdrawn", withdrawnAt: new Date().toISOString() }, { status: "withdrawn" });
  audit(storyId, "grant.withdrawn", { grantId, reason, note: "Previously published copies cannot be recalled by ShotDesk." });
}

export function setGrantExpiry(storyId: string, grantId: string, expiresAt: string) {
  const g = get<GrantData>("contributor_grants", grantId);
  if (!g || g.data.storyId !== storyId) throw new Error("Grant not found");
  update<GrantData>("contributor_grants", grantId, { ...g.data, expiresAt });
}

export function readUpload(storyId: string, uploadId: string): { bytes: Buffer; mime: string } | null {
  if (!/^upl_[a-f0-9]{16}$/.test(uploadId)) return null;
  const a = list<AssignmentData>("assignments", { story_id: storyId }).find((x) => x.data.response?.uploadId === uploadId);
  if (!a) return null;
  const mime = a.data.response?.uploadMime ?? "application/octet-stream";
  const row = get<{ b64: string }>("private_uploads", uploadId);
  if (row && row.meta.story_id === storyId) return { bytes: Buffer.from(row.data.b64, "base64"), mime };
  // Uploads saved before database storage existed live on the local disk.
  const f = path.join(UPLOAD_DIR, uploadId);
  if (!fs.existsSync(f)) return null;
  return { bytes: fs.readFileSync(f), mime };
}

export function pairingsForSentence(storyId: string, sentenceId: string) {
  return list<PairingDecision>("pairing_decisions", { story_id: storyId }).filter((p) => p.data.sentenceId === sentenceId && !p.data.stale);
}
