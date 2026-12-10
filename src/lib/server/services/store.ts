import "server-only";
import { findOne, get, list, type Doc } from "../db";
import type { Asset, Claim, Incident, PairingDecision, ProviderRun, RightsDecision, Sentence, SourceEvidence, TaxonomyAssignment } from "@/lib/domain/types";
import type { SentenceChange } from "@/lib/domain/revisions";
import type { ApprovalView } from "@/lib/domain/export";
import type { GrantView } from "@/lib/domain/rights";
import type { CheckResult, EditionStatus } from "@/lib/domain/translation";

export interface StoryData {
  title: string;
  mode: "live" | "fixture";
  scriptLanguage: string;
  declaredScriptLanguage: string | null;
  editorLanguage: string;
  defaultReaderTag: string;
  referenceTime: string;
  currentRevisionId: string;
  analysisMethod: "model" | "heuristic" | "fixture";
  analysisModel: string | null;
  analysisError: string | null;
  lastSearchRunId: string | null;
  fixtureLabel?: string | null;
}

export interface RevisionData {
  no: number;
  text: string;
  author: string;
  note: string | null;
  createdAt: string;
  sentences: Sentence[];
  changes: SentenceChange[] | null;
  parentId: string | null;
}

export interface SearchRunData {
  mode: "live" | "fixture";
  state: "running" | "completed" | "completed-zero" | "no-clear" | "partial" | "failed" | "fixture";
  startedAt: string;
  finishedAt: string | null;
  revisionId: string;
  stage: string;
  summary: string | null;
  counts: { candidates: number; cleared: number; review: number; rejected: number; linkOnly: number };
}

export interface ApprovalData extends ApprovalView {
  sentenceId: string;
  invalidatedReason: string | null;
}

export interface ShotChoice {
  sentenceId: string;
  clauseId: string;
  assetId: string | null;
  pairingId: string | null;
  aspect: "16:9" | "9:16" | "1:1";
  labelAnchor: "frame-bottom-left" | "safe-center";
  chosenBy: "system" | "editor";
}

export interface AssignmentData {
  storyId: string;
  sentenceId: string;
  revisionId: string;
  sentenceSnapshot: string;
  clauseText: string;
  gap: string;
  proposedUse: string;
  channels: string[];
  creditSuggestion: string;
  contributorName: string;
  contributorLanguage: string;
  newsroom: string;
  status: "draft" | "link-created" | "responded" | "declined" | "contact-requested" | "expired" | "withdrawn" | "accepted" | "rejected";
  tokenDigest: string | null;
  expiresAt: string | null;
  consumedAt: string | null;
  createdAt: string;
  demo: boolean;
  response: null | {
    kind: "upload" | "correction-only" | "decline" | "contact";
    correction: string | null;
    authorship: string | null;
    captureDetails: string | null;
    uncertainty: string | null;
    thirdParty: string | null;
    credit: string | null;
    channels: string[];
    geography: string;
    expiresAt: string | null;
    allowEdits: boolean;
    consentText: string;
    consentLanguage: string;
    uploadId: string | null;
    uploadName: string | null;
    uploadMime: string | null;
    receivedAt: string;
    scopeDiffers: boolean;
  };
  review: null | { decision: "accepted" | "rejected"; by: string; at: string; note: string | null; appliedCaption: string | null };
}

export interface GrantData extends GrantView {
  assignmentId: string;
  assetId: string | null;
  revisionId: string;
  sentenceSnapshot: string;
  consentLanguage: string;
  media: string[];
  createdAt: string;
  withdrawnAt: string | null;
}

export interface EditionData {
  tag: string;
  status: EditionStatus;
  provider: string | null;
  revisionId: string;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewerAttestation: string | null;
  unavailableReason: string | null;
  headline: { text: string; claimIds: string[] } | null;
  summary: { text: string; claimIds: string[] } | null;
  whereWhen: { text: string; claimIds: string[] } | null;
  ui?: Record<string, string>;
  error: string | null;
}

export interface TranslatedItemData {
  editionId: string;
  tag: string;
  kind: "claim" | "caption" | "subtitle" | "headline" | "summary" | "where-when" | "quotation";
  claimId: string | null;
  claimVersion: number | null;
  sentenceId: string | null;
  assetId: string | null;
  sourceText: string;
  text: string;
  checks: CheckResult[];
  status: EditionStatus;
  isQuotation: boolean;
  backTranslation: string | null;
}

export function getStory(id: string): Doc<StoryData> | null {
  return get<StoryData>("stories", id);
}
export function currentRevision(storyId: string): Doc<RevisionData> {
  const s = getStory(storyId);
  if (!s) throw new Error("Story not found");
  return get<RevisionData>("script_revisions", s.data.currentRevisionId)!;
}
export const revisions = (storyId: string) => list<RevisionData>("script_revisions", { story_id: storyId });
export const incidents = (storyId: string) => list<Incident>("incidents", { story_id: storyId });
export const taxonomy = (storyId: string) => list<TaxonomyAssignment>("taxonomy_assignments", { story_id: storyId });
export const claims = (storyId: string) => list<Claim>("claims", { story_id: storyId });
export const assets = (storyId: string) => list<Asset>("assets", { story_id: storyId });
export const rights = (storyId: string) => list<RightsDecision>("rights_decisions", { story_id: storyId });
export const pairings = (storyId: string) => list<PairingDecision>("pairing_decisions", { story_id: storyId });
export const approvals = (storyId: string) => list<ApprovalData>("editorial_approvals", { story_id: storyId });
export const evidence = (storyId: string) => list<SourceEvidence>("source_evidence", { story_id: storyId });
export const searchRuns = (storyId: string) => list<SearchRunData>("search_runs", { story_id: storyId });
export const providerRuns = (runId: string) => list<ProviderRun>("provider_runs", { parent_id: runId });
export const assignments = (storyId: string) => list<AssignmentData>("assignments", { story_id: storyId });
export const grants = (storyId: string) => list<GrantData>("contributor_grants", { story_id: storyId });
export const editions = (storyId: string) => list<EditionData>("language_editions", { story_id: storyId });
export const translatedItems = (editionId: string) => list<TranslatedItemData>("translated_claims", { parent_id: editionId });
export const shotChoices = (storyId: string) => list<ShotChoice>("shot_choices", { story_id: storyId });
export function edition(storyId: string, tag: string) {
  return findOne<EditionData>("language_editions", { story_id: storyId, key: tag });
}
