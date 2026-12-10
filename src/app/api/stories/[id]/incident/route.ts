import { z } from "zod";
import { body, handle, ok, requireEditor } from "@/lib/server/http";
import { overrideTaxonomy, updateIncidentLocation } from "@/lib/server/services/story";
import { isValidTimeZone } from "@/lib/domain/time";

export async function POST(req: Request, ctx: RouteContext<"/api/stories/[id]/incident">) {
  return handle(async () => {
    const editor = await requireEditor();
    const { id } = await ctx.params;
    const b = await body(
      req,
      z.object({
        incidentId: z.string(),
        taxonomy: z.object({ sectionId: z.string(), subsectionId: z.string(), reason: z.string().min(3).max(300) }).optional(),
        location: z.object({ name: z.string().min(2).max(120), timezone: z.string().max(60).nullable(), country: z.string().max(80).nullable() }).optional(),
      }),
    );
    if (b.taxonomy) overrideTaxonomy(id, b.incidentId, b.taxonomy.sectionId, b.taxonomy.subsectionId, editor, b.taxonomy.reason);
    if (b.location) {
      if (b.location.timezone && !isValidTimeZone(b.location.timezone)) throw new Error("Unknown IANA timezone");
      updateIncidentLocation(id, b.incidentId, b.location, editor);
    }
    return ok({ ok: true });
  });
}
