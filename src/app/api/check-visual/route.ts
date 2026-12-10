import { z } from "zod";
import { body, handle, HttpError, isEditor, ok } from "@/lib/server/http";
import { checkVisual } from "@/lib/server/services/check-visual";

const Schema = z.object({
  url: z.string().trim().url().max(2000),
  incidentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export async function POST(req: Request) {
  return handle(async () => {
    if (!(await isEditor())) throw new HttpError(401, "Sign in first");
    const b = await body(req, Schema);
    return ok(await checkVisual(b.url, b.incidentDate ?? null));
  });
}
