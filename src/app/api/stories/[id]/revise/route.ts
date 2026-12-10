import { z } from "zod";
import { body, handle, ok, requireEditor } from "@/lib/server/http";
import { reviseScript } from "@/lib/server/services/story";

export const maxDuration = 120;

export async function POST(req: Request, ctx: RouteContext<"/api/stories/[id]/revise">) {
  return handle(async () => {
    const editor = await requireEditor();
    const { id } = await ctx.params;
    const b = await body(req, z.object({ text: z.string().min(10).max(8000), baseRevisionId: z.string().nullable(), note: z.string().max(300).nullable().optional() }));
    return ok(await reviseScript(id, b.text, editor, b.note ?? null, b.baseRevisionId));
  });
}
