import "server-only";
import { apiFetch } from "../net";
import { normalizeLicense } from "@/lib/domain/rights";
import type { LicenseInfo } from "@/lib/domain/types";

// Openverse: openly licensed images aggregated from Flickr and other sources.
// Openverse does not provide capture or upload dates in search results, so
// those stay unknown. Wikimedia results are skipped (Commons is queried directly).

export interface OpenverseItem {
  id: string;
  title: string;
  landingUrl: string;
  mediaUrl: string;
  thumbUrl: string | null;
  creator: string | null;
  source: string;
  license: LicenseInfo;
  tags: string[];
}

export async function searchOpenverse(query: string, limit = 6): Promise<OpenverseItem[]> {
  const qs = new URLSearchParams({ q: query, page_size: String(Math.min(limit * 2, 20)), mature: "false" });
  const res = await apiFetch(`https://api.openverse.org/v1/images/?${qs}`, { headers: { "user-agent": "ShotDesk/0.1 (hackathon demo)" }, timeoutMs: 15_000 });
  if (res.status === 429) throw new Error("Openverse rate limit reached");
  if (!res.ok) throw new Error(`Openverse HTTP ${res.status}`);
  const data = (await res.json()) as { results?: Array<Record<string, unknown>> };
  return (data.results ?? [])
    .filter((r) => !/wikimedia/i.test(String(r.source ?? "")))
    .slice(0, limit)
    .map((r) => {
      const code = String(r.license ?? "");
      const version = (r.license_version as string | undefined) ?? null;
      const url = (r.license_url as string | undefined) ?? null;
      const normalized = normalizeLicense(code === "cc0" ? "CC0" : code === "pdm" ? "Public Domain Mark" : `CC ${code} ${version ?? ""}`, url);
      return {
        id: String(r.id),
        title: String(r.title ?? "Untitled"),
        landingUrl: String(r.foreign_landing_url ?? ""),
        mediaUrl: String(r.url ?? ""),
        thumbUrl: (r.thumbnail as string | undefined) ?? null,
        creator: (r.creator as string | undefined) ?? null,
        source: String(r.source ?? r.provider ?? "openverse"),
        license: { code: normalized.code, version: normalized.version ?? version, name: `${code.toUpperCase()} ${version ?? ""}`.trim(), url, attributionRequired: code !== "cc0" && code !== "pdm", terms: null },
        tags: ((r.tags as Array<{ name: string }> | undefined) ?? []).map((t) => t.name).slice(0, 12),
      };
    });
}
