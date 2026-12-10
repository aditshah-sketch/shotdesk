import "server-only";
import { get, list } from "../db";
import { capabilitySummary } from "../config";
import type { Asset, Claim, Incident, PairingDecision, ProviderRun, RightsDecision, SourceEvidence, TaxonomyAssignment } from "@/lib/domain/types";
import { getSection, getSubsection } from "@/lib/domain/taxonomy";
import { RIGHTS_DISCLAIMER } from "@/lib/domain/rights";
import { approvals, assignments, currentRevision, editions, getStory, grants, revisions, searchRuns, shotChoices, type ApprovalData, type AssignmentData, type GrantData } from "./store";

// Serializable aggregate for the editor workspace. Private contributor data
// (contact preferences, upload file names, tokens) is not included here beyond
// what the editor needs to review.

export function storyView(storyId: string) {
  const story = getStory(storyId);
  if (!story) return null;
  const rev = currentRevision(storyId);
  const incs = list<Incident>("incidents", { story_id: storyId }).map((x) => x.data);
  const tax = list<TaxonomyAssignment>("taxonomy_assignments", { story_id: storyId })
    .filter((t) => t.meta.key === "primary" || t.meta.key === "secondary")
    .map((t) => ({ ...t.data, id: t.id, sectionLabel: getSection(t.data.sectionId)?.label ?? t.data.sectionId, subsectionLabel: getSubsection(t.data.subsectionId)?.subsection.label ?? t.data.subsectionId }));
  const claims = list<Claim & { history?: unknown[] }>("claims", { story_id: storyId }).filter((c) => c.meta.status === "current").map((c) => c.data);
  const assets = list<Asset>("assets", { story_id: storyId }).map((a) => a.data);
  const rights = Object.fromEntries(list<RightsDecision>("rights_decisions", { story_id: storyId }).map((r) => [r.data.assetId, r.data]));
  const pairings = list<PairingDecision>("pairing_decisions", { story_id: storyId }).map((p) => ({ ...p.data, id: p.id }));
  const runs = searchRuns(storyId).map((r) => ({ id: r.id, ...r.data, providers: list<ProviderRun>("provider_runs", { parent_id: r.id }).map((p) => p.data) }));
  const evidence = list<SourceEvidence>("source_evidence", { story_id: storyId }).map((e) => e.data);
  const appr = approvals(storyId).map((a) => a.data as ApprovalData);
  const asg = assignments(storyId).map((a) => ({ id: a.id, ...(a.data as AssignmentData), tokenDigest: undefined }));
  const grs = grants(storyId).map((g) => g.data as GrantData);
  const eds = editions(storyId).map((e) => ({ id: e.id, tag: e.data.tag, status: e.data.status, reviewedBy: e.data.reviewedBy, createdAt: e.data.createdAt, provider: e.data.provider, unavailableReason: e.data.unavailableReason }));
  const exports = list<{ ok: boolean; createdAt: string; revisionNo: number; lines: unknown[]; blocked: unknown[] }>("export_manifests", { story_id: storyId }).map((e) => ({ id: e.id, ok: e.data.ok, createdAt: e.data.createdAt, revisionNo: e.data.revisionNo, included: e.data.lines.length, blocked: e.data.blocked.length }));
  return {
    story: { id: storyId, ...story.data },
    revision: { id: rev.id, ...rev.data },
    revisions: revisions(storyId).map((r) => ({ id: r.id, no: r.data.no, author: r.data.author, note: r.data.note, createdAt: r.data.createdAt, text: r.data.text, changes: r.data.changes })),
    incidents: incs,
    taxonomy: tax,
    claims,
    assets,
    rights,
    pairings,
    approvals: appr,
    choices: shotChoices(storyId).map((c) => c.data),
    runs,
    evidence,
    assignments: asg,
    grants: grs,
    editions: eds,
    exports,
    capabilities: capabilitySummary(),
    disclaimer: RIGHTS_DISCLAIMER,
  };
}
export type StoryView = NonNullable<ReturnType<typeof storyView>>;

export function storyIndex(filters: { section?: string; subsection?: string; reach?: string; stage?: string; edition?: string; mode?: string }) {
  return list<{ title: string; mode: string; defaultReaderTag: string; referenceTime: string; scriptLanguage: string }>("stories", {}, "created_at DESC")
    .map((s) => {
      const incs = list<Incident>("incidents", { story_id: s.id }).map((x) => x.data);
      const tax = list<TaxonomyAssignment>("taxonomy_assignments", { story_id: s.id }).filter((t) => t.meta.key === "primary" || t.meta.key === "secondary").map((t) => t.data);
      const eds = list<{ tag: string; status: string }>("language_editions", { story_id: s.id }).map((e) => e.data);
      return { id: s.id, createdAt: s.createdAt, ...s.data, incidents: incs.map((i) => ({ label: i.label, place: i.location.name, country: i.location.country, reach: i.reach, stage: i.stage, eventTime: i.eventTime })), taxonomy: tax.map((t) => ({ role: t.role, sectionId: t.sectionId, subsectionId: t.subsectionId })), editions: eds };
    })
    .filter((s) => {
      if (filters.mode && s.mode !== filters.mode) return false;
      if (filters.section && !s.taxonomy.some((t) => t.sectionId === filters.section)) return false;
      if (filters.subsection && !s.taxonomy.some((t) => t.subsectionId === filters.subsection)) return false;
      if (filters.reach && !s.incidents.some((i) => i.reach === filters.reach)) return false;
      if (filters.stage && !s.incidents.some((i) => i.stage === filters.stage)) return false;
      if (filters.edition && !s.editions.some((e) => e.tag === filters.edition && e.status !== "unavailable")) return false;
      return true;
    });
}

export function assetById(id: string) {
  return get<Asset>("assets", id)?.data ?? null;
}
