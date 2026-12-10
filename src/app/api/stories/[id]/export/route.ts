import { z } from "zod";
import { body, handle, ok, requireEditor } from "@/lib/server/http";
import { runExport } from "@/lib/server/services/export";

export async function POST(req: Request, ctx: RouteContext<"/api/stories/[id]/export">) {
  return handle(async () => {
    await requireEditor();
    const { id } = await ctx.params;
    const b = await body(req, z.object({ channels: z.array(z.enum(["website", "broadcast", "social-video"])).min(1), includeReviewedYellow: z.boolean().default(false), receiverPreservesOverlays: z.boolean().default(true), editionTags: z.array(z.string().max(16)).max(6).default([]), clientRevisionId: z.string().nullable().default(null) }));
    return ok(runExport(id, b));
  });
}
