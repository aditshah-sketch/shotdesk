import { expect, test } from "@playwright/test";
import { fixtureStory, storyView } from "./helpers";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364f8ffbf1e000502027f5d7f4b0000000049454e44ae426082", "hex");

test("contributor: private link → mobile upload → single use", async ({ page, request }) => {
  const id = await fixtureStory(request, "ta");
  const v = await storyView(request, id);
  const sentence = v.revision.sentences[3];
  const d = await (await request.post(`/api/stories/${id}/assignments`, { data: { action: "draft", sentenceId: sentence.id, gap: "No current photo of the firefighters", proposedUse: "Website story", channels: ["website"], creditSuggestion: "Reader photo", contributorName: "Test Contributor", contributorLanguage: "en", demo: true } })).json();
  const link = await (await request.post(`/api/stories/${id}/assignments`, { data: { action: "link", assignmentId: d.assignmentId } })).json();
  const path = new URL(link.url).pathname;

  await page.goto(path);
  await expect(page.getByText(sentence.text.slice(0, 20)).first()).toBeVisible();
  await page.locator('input[name="kindChoice"]').first().check();
  await page.locator("#file").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: PNG });
  await page.locator('input[name="mine"]').first().check();
  await page.locator('input[name="consent"]').check();
  await page.getByRole("button", { name: /Send my answer/i }).click();
  await expect(page.getByText(/Thank you/i)).toBeVisible();

  // The link is single-use.
  await page.goto(path);
  await expect(page.getByText(/already been answered/i)).toBeVisible();
  // The upload is not publicly reachable.
  const v2 = await storyView(request, id);
  expect(JSON.stringify(v2)).not.toMatch(/private-uploads/);
});
