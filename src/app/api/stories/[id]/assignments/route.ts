import { z } from "zod";
import { body, handle, ok, requireEditor } from "@/lib/server/http";
import { afterReview, createLink, draftAssignment, reviewContribution, withdrawAssignment, withdrawGrant, setGrantExpiry } from "@/lib/server/services/contributor";

const Post = z.discriminatedUnion("action", [
  z.object({ action: z.literal("draft"), sentenceId: z.string(), gap: z.string().min(3).max(500), proposedUse: z.string().min(3).max(500), channels: z.array(z.string()).min(1), creditSuggestion: z.string().max(120), contributorName: z.string().max(120), contributorLanguage: z.string().max(16), demo: z.boolean().optional() }),
  z.object({ action: z.literal("link"), assignmentId: z.string(), days: z.number().int().min(1).max(14).optional() }),
  z.object({ action: z.literal("withdraw"), assignmentId: z.string() }),
  z.object({ action: z.literal("review"), assignmentId: z.string(), decision: z.enum(["accepted", "rejected"]), note: z.string().max(500).nullable().optional(), applyCaption: z.string().max(300).nullable().optional() }),
  z.object({ action: z.literal("withdraw-grant"), grantId: z.string(), reason: z.string().max(300) }),
  z.object({ action: z.literal("expire-grant"), grantId: z.string(), expiresAt: z.string() }),
]);

export async function POST(req: Request, ctx: RouteContext<"/api/stories/[id]/assignments">) {
  return handle(async () => {
    const editor = await requireEditor();
    const { id } = await ctx.params;
    const b = await body(req, Post);
    switch (b.action) {
      case "draft":
        return ok({ assignmentId: draftAssignment(id, b.sentenceId, b) }, 201);
      case "link": {
        const { token, expiresAt } = createLink(id, b.assignmentId, b.days);
        const origin = new URL(req.url).origin;
        return ok({ url: `${origin}/c/${token}`, expiresAt, note: "Copy this private link and send it yourself. ShotDesk does not contact anyone. It is shown only once." });
      }
      case "withdraw":
        withdrawAssignment(id, b.assignmentId);
        return ok({ ok: true });
      case "review": {
        const r = reviewContribution(id, b.assignmentId, b.decision, editor, b.note ?? null, b.applyCaption ?? null);
        const { get } = await import("@/lib/server/db");
        const a = get<{ sentenceId: string }>("assignments", b.assignmentId);
        if (a) afterReview(id, a.data.sentenceId);
        return ok(r);
      }
      case "withdraw-grant":
        withdrawGrant(id, b.grantId, b.reason);
        return ok({ ok: true });
      case "expire-grant":
        setGrantExpiry(id, b.grantId, b.expiresAt);
        return ok({ ok: true });
    }
  });
}
