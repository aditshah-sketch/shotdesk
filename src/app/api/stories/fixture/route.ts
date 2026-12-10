import { z } from "zod";
import { body, handle, ok, requireEditor } from "@/lib/server/http";
import { createFixtureStory } from "@/lib/server/services/fixtures";

export async function POST(req: Request) {
  return handle(async () => {
    await requireEditor();
    const b = await body(req, z.object({ readerTag: z.string().max(16).default("ta") }));
    const id = await createFixtureStory({ readerTag: b.readerTag });
    return ok({ id }, 201);
  });
}
