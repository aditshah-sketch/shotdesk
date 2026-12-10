import type { ClaimStatus, Priority, Reach, Stage } from "./taxonomy";
import type { RelativeTerm, TimeValue } from "./time";

export type Mode = "live" | "fixture";
export type Lane = "incident" | "context";

export interface Sentence {
  id: string;
  index: number;
  start: number;
  end: number;
  text: string;
}

export interface Clause {
  id: string;
  sentenceId: string;
  start: number;
  end: number;
  text: string;
}

export type ClaimKind = "observed" | "official-statement" | "witness" | "allegation" | "forecast" | "scheduled" | "inference";

export interface Entity {
  text: string;
  type: "person" | "organisation" | "place" | "object" | "event" | "other";
  /** Local-language / original-script name if known (e.g. 渋谷駅) */
  localName?: string | null;
}

export interface Quantity {
  text: string;
  value: string;
  unit: string | null;
}

export interface Claim {
  id: string;
  /** Increments whenever the claim's wording or facts change */
  version: number;
  storyId: string;
  revisionId: string;
  incidentId: string | null;
  sentenceId: string;
  clauseId: string;
  text: string;
  kind: ClaimKind;
  attribution: string | null;
  qualifiers: string[];
  negated: boolean;
  quantities: Quantity[];
  entities: Entity[];
  timeExpressions: Array<{ text: string; term: RelativeTerm; resolved: TimeValue }>;
  status: ClaimStatus;
  evidenceIds: string[];
}

export interface IncidentLocation {
  name: string | null;
  localNames: string[];
  admin: string | null;
  country: string | null;
  countryCode: string | null;
  timezone: string | null;
  ambiguous: boolean;
  ambiguityNote: string | null;
}

export interface Incident {
  id: string;
  storyId: string;
  label: string;
  location: IncidentLocation;
  affectedAreas: string[];
  eventTime: TimeValue;
  sourceLanguages: string[];
  reach: Reach;
  reachNote: string | null;
  stage: Stage;
  stageReason: string | null;
  priority: Priority;
  priorityReason: string | null;
  asOf: string;
  searchPlan: {
    incident: Array<{ q: string; lang: string }>;
    context: Array<{ q: string; lang: string; subject: string }>;
  };
}

export interface TaxonomyAssignment {
  id: string;
  incidentId: string;
  sectionId: string;
  subsectionId: string;
  role: "primary" | "secondary";
  reason: string;
  evidence: string[];
  source: "model" | "heuristic" | "editor";
  taxonomyVersion: string;
}

export interface LicenseInfo {
  code: string | null; // normalised: cc0, pd, cc-by, cc-by-sa, cc-by-nc, cc-by-nd, ..., godl-india, pdl-1.0, arr, custom
  name: string | null; // as shown by the source
  version: string | null;
  url: string | null;
  attributionRequired: boolean | null;
  terms: string | null;
}

export type AssetProvider = "wikimedia-commons" | "openverse" | "web-page" | "social-reference" | "contributor" | "text-card";

export interface AssetFlags {
  socialPlatform?: string | null;
  watermark?: string | null;
  agencyCredit?: string | null;
  stockSource?: string | null;
  otherChannel?: string | null;
  brandOwned?: string | null;
  allRightsReserved?: boolean;
  synthetic?: "explicit" | null;
  syntheticNote?: string | null;
  manipulated?: string | null;
  ownershipConflict?: string | null;
  noPreviewReason?: string | null;
}

export interface Asset {
  id: string;
  storyId: string;
  incidentId: string | null;
  searchRunId: string | null;
  mode: Mode;
  provider: AssetProvider;
  lane: Lane;
  kind: "image" | "video" | "social-link" | "text-card";
  sourceUrl: string;
  mediaUrl: string | null;
  previewUrl: string | null;
  title: string;
  description: string | null;
  visibleContent: string | null;
  viewerImpression: string | null;
  creator: string | null;
  uploader: string | null;
  rightsHolder: string | null;
  publisher: string | null;
  sourceFamily: string | null;
  license: LicenseInfo;
  postedAt: TimeValue;
  captureAt: TimeValue;
  earliestSeen: { url: string; time: TimeValue; note: string } | null;
  retrievedAt: string;
  originalLanguage: string | null;
  categories: string[];
  flags: AssetFlags;
  excerpt: string | null;
  evidenceIds: string[];
  matchedQuery: string | null;
}

export type RightsLabel = "green" | "blue" | "yellow" | "link-only" | "excluded" | "hold";

export interface RightsDecision {
  assetId: string;
  label: RightsLabel;
  code: string;
  reason: string;
  basis: string[];
  conditions: string[];
  credit: string | null;
  resolveBy: string | null;
  policyVersion: string;
}

export type DimState = "supported" | "contradicted" | "unknown" | "not-required";
export type Dimension = "subject" | "location" | "event" | "date" | "action" | "attribution" | "clarity" | "role";

export interface DimensionResult {
  state: DimState;
  note: string;
  evidenceIds: string[];
}

export interface PairingDecision {
  id: string;
  storyId: string;
  assetId: string;
  sentenceId: string;
  clauseId: string;
  revisionId: string;
  clauseText: string;
  role: Lane;
  dims: Record<Dimension, DimensionResult>;
  requiredWords: Array<{ text: string; needs: string; state: DimState; note: string }>;
  silentViewing: string;
  verdict: "eligible" | "review" | "ineligible";
  reasons: string[];
  caption: string;
  requiredLabel: string | null;
  narrowerCaption: string | null;
  createdAt: string;
  stale: boolean;
}

export interface SourceEvidence {
  id: string;
  storyId: string;
  searchRunId: string | null;
  mode: Mode;
  url: string;
  publisher: string | null;
  sourceFamily: string;
  kind: "article" | "official" | "commons-file" | "social" | "contributor" | "openverse";
  language: string | null;
  title: string | null;
  excerpt: string | null;
  publishedAt: TimeValue;
  retrievedAt: string;
  fields: Record<string, string>;
}

export type ProviderState = "running" | "ok" | "zero-results" | "error" | "timeout" | "unavailable" | "not-configured" | "budget-exhausted" | "cache" | "fixture";

export interface ProviderRun {
  id: string;
  searchRunId: string;
  provider: string;
  lane: Lane;
  query: string;
  language: string;
  state: ProviderState;
  resultCount: number;
  error: string | null;
  elapsedMs: number | null;
  checkedAt: string;
}

export type SearchRunState = "running" | "completed" | "completed-zero" | "no-clear" | "partial" | "failed" | "fixture";
