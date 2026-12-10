import { handle, HttpError, requireEditor } from "@/lib/server/http";
import { readUpload } from "@/lib/server/services/contributor";

// Private contributor originals: editor-only, never cached publicly.
export async function GET(_req: Request, ctx: RouteContext<"/api/stories/[id]/uploads/[uid]">) {
  return handle(async () => {
    await requireEditor();
    const { id, uid } = await ctx.params;
    const f = readUpload(id, uid);
    if (!f) throw new HttpError(404, "Not found");
    return new Response(new Uint8Array(f.bytes), { headers: { "content-type": f.mime, "cache-control": "private, no-store", "content-disposition": "inline", "x-robots-tag": "noindex" } });
  });
}
