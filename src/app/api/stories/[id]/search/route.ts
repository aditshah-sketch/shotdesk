import { after } from "next/server";
import { handle, ok, requireEditor } from "@/lib/server/http";
import { executeSearchRun, startSearchRun } from "@/lib/server/services/search";

export const maxDuration = 300;

export async function POST(_req: Request, ctx: RouteContext<"/api/stories/[id]/search">) {
  return handle(async () => {
    await requireEditor();
    const { id } = await ctx.params;
    const runId = startSearchRun(id);
    after(() => executeSearchRun(id, runId));
    return ok({ runId }, 202);
  });
}
