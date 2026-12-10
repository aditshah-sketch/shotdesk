import { handle, HttpError, requireEditor } from "@/lib/server/http";
import { get } from "@/lib/server/db";
import type { ExportResult } from "@/lib/server/services/export";

export async function GET(_req: Request, ctx: RouteContext<"/api/stories/[id]/export/[eid]/[file]">) {
  return handle(async () => {
    await requireEditor();
    const { id, eid, file } = await ctx.params;
    const e = get<ExportResult>("export_manifests", eid);
    if (!e || e.meta.story_id !== id) throw new HttpError(404, "Export not found");
    const send = (text: string, type: string, name: string) => new Response(text, { headers: { "content-type": `${type}; charset=utf-8`, "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
    if (file === "shot-list.txt") return send(e.data.files.shotList, "text/plain", file);
    if (file === "manifest.json") return send(e.data.files.manifest, "application/json", file);
    if (file === "credits.txt") return send(e.data.files.credits, "text/plain", file);
    const m = /^subtitles-([A-Za-z-]+)\.(srt|vtt)$/.exec(file);
    if (m) {
      const s = e.data.subtitles[m[1]];
      const text = m[2] === "srt" ? s?.srt : s?.vtt;
      if (!text) throw new HttpError(409, s?.blockedReason ?? "Subtitles unavailable");
      return send(text, m[2] === "srt" ? "application/x-subrip" : "text/vtt", file);
    }
    throw new HttpError(404, "Unknown file");
  });
}
