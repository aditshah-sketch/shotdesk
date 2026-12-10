import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";

beforeAll(() => {
  fs.rmSync(".data-test", { recursive: true, force: true });
});

describe("fixture story end-to-end (server services, frozen fixture time)", async () => {
  const { createFixtureStory } = await import("@/lib/server/services/fixtures");
  const store = await import("@/lib/server/services/store");

  it("creates the labelled fixture story with decisions", async () => {
    const id = await createFixtureStory();
    const story = store.getStory(id)!;
    expect(story.data.mode).toBe("fixture");
    const inc = store.incidents(id)[0].data;
    expect(inc.location.timezone).toBe("Asia/Tokyo");
    expect(inc.eventTime.value).toBe("2026-12-10");
    expect(inc.eventTime.partOfDay).toBe("morning");
    const rights = store.rights(id).map((r) => [store.assets(id).find((a) => a.id === r.data.assetId)!.data.title, r.data.label, r.data.code]);
    console.log(rights);
    const choices = store.shotChoices(id).map((c) => c.data);
    console.log(choices);
    const pairs = store.pairings(id).map((p) => [p.data.sentenceId, p.data.assetId, p.data.verdict, p.data.reasons.join(" | ")]);
    console.log(pairs);
  });
});
