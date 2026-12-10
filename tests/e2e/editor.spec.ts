import { expect, test } from "@playwright/test";
import { storyView } from "./helpers";

test("editor: fixture demo from intake reaches a sourced shot decision", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /labelled fixture demo/i }).click();
  await page.waitForURL(/\/stories\/sty_/);
  await expect(page.getByText(/FIXTURE/).first()).toBeVisible();
  // Every coloured rights status carries a text label.
  await expect(page.getByText(/Free with credit|Free to use/).first()).toBeVisible();
  await expect(page.getByText("FILE IMAGE").first()).toBeVisible();
  const id = page.url().match(/sty_[a-f0-9]+/)![0];
  const v = await storyView(request, id);
  expect(v.story.mode ?? v.story.data?.mode).toBe("fixture");
  // No live provider was called for a fixture story.
  expect(JSON.stringify(v.runs)).not.toMatch(/scrapingbee|"state":"ok"/i);
});

test("editor: a stale tab cannot export", async ({ request }) => {
  const r = await request.post("/api/stories/fixture", { data: { readerTag: "ta" } });
  const { id } = await r.json();
  const x = await request.post(`/api/stories/${id}/export`, { data: { channels: ["website"], editionTags: [], clientRevisionId: "rev_not_current" } });
  const body = await x.json();
  expect(body.fatal?.length ?? 0).toBeGreaterThan(0);
  expect(body.lines?.length ?? 0).toBe(0);
});
