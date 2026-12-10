import { z } from "zod";
import { body, handle, HttpError, ok, requireEditor } from "@/lib/server/http";
import { editTranslatedItem, getEdition, reviewEdition, saveHumanEdition, sourcePack } from "@/lib/server/services/editions";

export async function GET(_req: Request, ctx: RouteContext<"/api/stories/[id]/editions/[tag]">) {
  return handle(async () => {
    const { id, tag } = await ctx.params;
    const e = getEdition(id, tag);
    return ok({ edition: e, pack: sourcePack(id).map((p) => ({ id: p.id, kind: p.kind, text: p.text, claimId: p.claimId, claimVersion: p.claimVersion })) });
  });
}

const Post = z.discriminatedUnion("action", [
  z.object({ action: z.literal("human"), author: z.string().min(2).max(80), texts: z.record(z.string(), z.string().max(2000)) }),
  z.object({ action: z.literal("review"), reviewer: z.string().min(2).max(80), attestation: z.string().min(10).max(400) }),
  z.object({ action: z.literal("edit-item"), itemId: z.string(), text: z.string().min(1).max(2000), editor: z.string().min(2).max(80) }),
]);

export async function POST(req: Request, ctx: RouteContext<"/api/stories/[id]/editions/[tag]">) {
  return handle(async () => {
    await requireEditor();
    const { id, tag } = await ctx.params;
    const b = await body(req, Post);
    if (b.action === "human") return ok(saveHumanEdition(id, tag, b.author, b.texts));
    if (b.action === "review") return ok(reviewEdition(id, tag, b.reviewer, b.attestation));
    if (b.action === "edit-item") {
      editTranslatedItem(id, tag, b.itemId, b.text, b.editor);
      return ok(getEdition(id, tag));
    }
    throw new HttpError(400, "Unknown action");
  });
}
