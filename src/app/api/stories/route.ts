import { after } from "next/server";
import { z } from "zod";
import { body, handle, ok, requireEditor } from "@/lib/server/http";
import { createStory } from "@/lib/server/services/story";
import { executeSearchRun, startSearchRun } from "@/lib/server/services/search";
import { storyIndex } from "@/lib/server/services/view";
import { isKnownTag } from "@/lib/domain/languages";

export const maxDuration = 300;

const Create = z.object({
  script: z.string().min(20).max(8000),
  declaredLanguage: z.string().max(12).nullable().optional(),
  editorLanguage: z.string().max(12).default("en"),
  readerTag: z.string().max(16).refine(isKnownTag, "Unknown reader language"),
  referenceTime: z.string().max(40).nullable().optional(),
  search: z.boolean().default(true),
});

export async function GET(req: Request) {
  return handle(async () => {
    const u = new URL(req.url);
    const f = Object.fromEntries(["section", "subsection", "reach", "stage", "edition", "mode"].map((k) => [k, u.searchParams.get(k) || undefined]));
    return ok({ stories: storyIndex(f) });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    await requireEditor();
    const b = await body(req, Create);
    const id = await createStory({ script: b.script, declaredLanguage: b.declaredLanguage ?? null, editorLanguage: b.editorLanguage, readerTag: b.readerTag, referenceTime: b.referenceTime ?? null, mode: "live" });
    let runId: string | null = null;
    if (b.search) {
      runId = startSearchRun(id);
      const rid = runId;
      after(() => executeSearchRun(id, rid));
    }
    return ok({ id, runId }, 201);
  });
}
