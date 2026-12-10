import { z } from "zod";
import { body, handle, ok, requireEditor } from "@/lib/server/http";
import { approve, revokeApproval } from "@/lib/server/services/decide";

export async function POST(req: Request, ctx: RouteContext<"/api/stories/[id]/approve">) {
  return handle(async () => {
    const editor = await requireEditor();
    const { id } = await ctx.params;
    const b = await body(req, z.object({ pairingId: z.string().optional(), revokeApprovalId: z.string().optional(), rationale: z.string().max(1000).nullable().optional(), clientRevisionId: z.string().nullable().optional(), editorName: z.string().max(80).optional() }));
    if (b.revokeApprovalId) {
      revokeApproval(id, b.revokeApprovalId, b.editorName || editor);
      return ok({ revoked: true });
    }
    if (!b.pairingId) throw new Error("pairingId required");
    return ok(approve(id, b.pairingId, b.editorName || editor, b.rationale ?? null, b.clientRevisionId ?? null));
  });
}
