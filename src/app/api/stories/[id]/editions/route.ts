import { z } from "zod";
import { body, handle, ok } from "@/lib/server/http";
import { generateEdition, requestTranslation } from "@/lib/server/services/editions";
import { isKnownTag } from "@/lib/domain/languages";
import { getStory } from "@/lib/server/services/store";

export const maxDuration = 180;

// Public: readers can ask for an edition to be prepared or request a human translation.
export async function POST(req: Request, ctx: RouteContext<"/api/stories/[id]/editions">) {
  return handle(async () => {
    const { id } = await ctx.params;
    if (!getStory(id)) throw new Error("Story not found");
    const b = await body(req, z.object({ tag: z.string().refine(isKnownTag, "Unknown language"), action: z.enum(["generate", "regenerate", "request-human"]).default("generate"), note: z.string().max(300).nullable().optional() }));
    if (b.action === "request-human") {
      requestTranslation(id, b.tag, b.note ?? null);
      return ok({ requested: true });
    }
    const story = getStory(id)!;
    if (story.data.mode === "fixture") {
      const { fixtureEdition } = await import("@/lib/server/services/fixture-editions");
      return ok(await fixtureEdition(id, b.tag));
    }
    return ok(await generateEdition(id, b.tag, { force: b.action === "regenerate" }));
  });
}
