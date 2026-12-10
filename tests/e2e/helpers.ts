import type { APIRequestContext } from "@playwright/test";

/** Create a labelled fixture story through the public API (no live search). */
export async function fixtureStory(request: APIRequestContext, readerTag = "ta"): Promise<string> {
  const r = await request.post("/api/stories/fixture", { data: { readerTag } });
  if (!r.ok()) throw new Error(`fixture story: ${r.status()} ${await r.text()}`);
  return (await r.json()).id;
}

export async function storyView(request: APIRequestContext, id: string) {
  return (await request.get(`/api/stories/${id}`)).json();
}
