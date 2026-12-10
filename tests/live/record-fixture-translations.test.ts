import { it, expect } from "vitest";
import fs from "node:fs";

// Records REAL machine-translation output for the fixture story so that the
// offline fixture demo and browser tests can show Tamil/Urdu editions without
// network access. The recording is labelled as such wherever it is used.
it("records Tamil and Urdu machine translations of the fixture source pack", async () => {
  fs.rmSync(".data-live-test", { recursive: true, force: true });
  const { createFixtureStory } = await import("@/lib/server/services/fixtures");
  const { sourcePack, machineTranslate } = await import("@/lib/server/services/editions");
  const id = await createFixtureStory();
  const pack = sourcePack(id);
  const out: Record<string, { model: string; recordedAt: string; items: Record<string, unknown> }> = {};
  for (const tag of ["ta", "ur"]) {
    const r = await machineTranslate(pack, tag, "es");
    const items: Record<string, unknown> = {};
    for (const t of r.items) {
      const src = pack.find((p) => p.id === t.id);
      if (src) items[src.text] = { ...t, backTranslation: r.back.get(t.id) ?? null };
    }
    out[tag] = { model: r.model, recordedAt: new Date().toISOString(), items };
    expect(Object.keys(items).length).toBeGreaterThan(4);
  }
  fs.writeFileSync("src/lib/server/services/fixture-translations.json", JSON.stringify(out, null, 2));
});
