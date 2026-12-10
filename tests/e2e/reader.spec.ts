import { expect, test } from "@playwright/test";
import { fixtureStory, storyView } from "./helpers";

test("reader: Tamil edition, then Urdu RTL, with no new incident search", async ({ page, request }) => {
  const id = await fixtureStory(request, "ta");
  await request.post(`/api/stories/${id}/editions`, { data: { action: "generate", tag: "ta" } });
  await page.goto(`/read/${id}?lang=ta`);
  const article = page.locator("article").first();
  await expect(article).toHaveAttribute("lang", "ta");
  await expect(article).toHaveAttribute("dir", "ltr");
  const runsBefore = (await storyView(request, id)).runs.length;

  await request.post(`/api/stories/${id}/editions`, { data: { action: "generate", tag: "ur" } });
  await page.goto(`/read/${id}?lang=ur`);
  await expect(article).toHaveAttribute("lang", "ur");
  await expect(article).toHaveAttribute("dir", "rtl");
  // Machine output is never shown as reviewed.
  await expect(page.getByText(/awaiting fluent review|machine translation/i).first()).toBeVisible();
  // No horizontal overflow (mobile layout holds).
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect((await storyView(request, id)).runs.length).toBe(runsBefore);
});

test("reader: a language without machine coverage offers a truthful path", async ({ page, request }) => {
  const id = await fixtureStory(request, "ta");
  await request.post(`/api/stories/${id}/editions`, { data: { action: "generate", tag: "sat" } });
  await page.goto(`/read/${id}?lang=sat`);
  await expect(page.getByText(/not available|unavailable|human/i).first()).toBeVisible();
});
