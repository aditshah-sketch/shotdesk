import type { Asset, Claim, Incident } from "@/lib/domain/types";
import { UNKNOWN_TIME, parseSourceTime, type TimeValue } from "@/lib/domain/time";

let n = 0;
export function asset(x: Partial<Asset> = {}): Asset {
  n++;
  return {
    id: `ast_t${n}`,
    storyId: "sty_t",
    incidentId: "inc_t",
    searchRunId: null,
    mode: "fixture",
    provider: "wikimedia-commons",
    lane: "context",
    kind: "image",
    sourceUrl: `https://commons.wikimedia.org/wiki/File:Test_${n}.jpg`,
    mediaUrl: `https://upload.wikimedia.org/test_${n}.jpg`,
    previewUrl: `https://upload.wikimedia.org/thumb/test_${n}.jpg`,
    title: `File:Test ${n}.jpg`,
    description: null,
    visibleContent: null,
    viewerImpression: null,
    creator: "Test Photographer",
    uploader: null,
    rightsHolder: "Test Photographer",
    publisher: "Wikimedia Commons",
    sourceFamily: null,
    license: { code: "cc-by", name: "CC BY 4.0", version: "4.0", url: "https://creativecommons.org/licenses/by/4.0", attributionRequired: true, terms: null },
    postedAt: UNKNOWN_TIME(),
    captureAt: UNKNOWN_TIME(),
    earliestSeen: null,
    retrievedAt: "2026-12-10T00:00:00Z",
    originalLanguage: null,
    categories: [],
    flags: {},
    excerpt: null,
    evidenceIds: [],
    matchedQuery: null,
    ...x,
  };
}

export function incident(x: Partial<Incident> = {}): Incident {
  const eventTime: TimeValue = { value: "2026-12-10", precision: "part-of-day", partOfDay: "morning", tz: "Asia/Tokyo", basis: "test", evidenceIds: [] };
  return {
    id: "inc_t",
    storyId: "sty_t",
    label: "Test incident",
    location: { name: "Shibuya Station", localNames: ["渋谷駅", "渋谷"], admin: "Tokyo", country: "Japan", countryCode: "JP", timezone: "Asia/Tokyo", ambiguous: false, ambiguityNote: null },
    affectedAreas: [],
    eventTime,
    sourceLanguages: ["ja", "en"],
    reach: "city-district",
    reachNote: null,
    stage: "breaking",
    stageReason: null,
    priority: "routine",
    priorityReason: null,
    asOf: "2026-12-10T00:30:00Z",
    searchPlan: { incident: [], context: [] },
    ...x,
  };
}

export function claim(text: string, x: Partial<Claim> = {}): Claim {
  return {
    id: `clm_${text.length}`,
    version: 1,
    storyId: "sty_t",
    revisionId: "rev_t",
    incidentId: "inc_t",
    sentenceId: "sen_t",
    clauseId: "sen_t.c0",
    text,
    kind: "observed",
    attribution: null,
    qualifiers: [],
    negated: false,
    quantities: [],
    entities: [],
    timeExpressions: [],
    status: "script-only",
    evidenceIds: [],
    ...x,
  };
}

export const t = parseSourceTime;
