import { handle, HttpError, ok, requireEditor } from "@/lib/server/http";
import { storyView } from "@/lib/server/services/view";

export async function GET(_req: Request, ctx: RouteContext<"/api/stories/[id]">) {
  return handle(async () => {
    await requireEditor();
    const { id } = await ctx.params;
    const v = storyView(id);
    if (!v) throw new HttpError(404, "Story not found");
    return ok(v);
  });
}
