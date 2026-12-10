import { z } from "zod";
import { body, handle, ok, requireEditor } from "@/lib/server/http";
import { chooseShot, setShotSettings } from "@/lib/server/services/decide";

export async function POST(req: Request, ctx: RouteContext<"/api/stories/[id]/choose">) {
  return handle(async () => {
    await requireEditor();
    const { id } = await ctx.params;
    const b = await body(req, z.object({ sentenceId: z.string(), assetId: z.string().optional(), aspect: z.enum(["16:9", "9:16", "1:1"]).optional(), labelAnchor: z.enum(["frame-bottom-left", "safe-center"]).optional() }));
    if (b.assetId) chooseShot(id, b.sentenceId, b.assetId, { aspect: b.aspect, labelAnchor: b.labelAnchor });
    else setShotSettings(id, b.sentenceId, { aspect: b.aspect, labelAnchor: b.labelAnchor });
    return ok({ ok: true });
  });
}
