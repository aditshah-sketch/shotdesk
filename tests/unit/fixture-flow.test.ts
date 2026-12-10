// Server flows on the labelled fixture (fictional incident, frozen reference
// time 2026-12-10T00:30Z, live providers disabled). Expected results come from
// the spec, not from model output.
import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";

beforeAll(() => {
  fs.rmSync(".data-test", { recursive: true, force: true });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);

describe("fixture story flows", async () => {
  const { createFixtureStory, FIXTURE_SCRIPT_ES } = await import("@/lib/server/services/fixtures");
  const store = await import("@/lib/server/services/store");
  const decide = await import("@/lib/server/services/decide");
  const { reviseScript } = await import("@/lib/server/services/story");
  const { startSearchRun } = await import("@/lib/server/services/search");
  const { fixtureEdition } = await import("@/lib/server/services/fixture-editions");
  const editions = await import("@/lib/server/services/editions");
  const { runExport } = await import("@/lib/server/services/export");
  const contrib = await import("@/lib/server/services/contributor");
  const { decideRights } = await import("@/lib/domain/rights");
  const { resolveTag } = await import("@/lib/domain/languages");

  let id = "";
  const sentences = () => store.currentRevision(id).data.sentences;
  const labelOf = (titlePart: string) => {
    const a = store.assets(id).find((x) => x.data.title?.includes(titlePart))!;
    return store.rights(id).find((r) => r.data.assetId === a.id)!.data;
  };
  const exportReq = (x: Partial<Parameters<typeof runExport>[1]> = {}) => ({ channels: ["website"], includeReviewedYellow: false, receiverPreservesOverlays: true, editionTags: [], clientRevisionId: store.currentRevision(id).id, ...x });

  it("24: a Spanish script about a Tokyo incident resolves the incident-local date and Japanese search languages", async () => {
    id = await createFixtureStory();
    expect(store.getStory(id)!.data.mode).toBe("fixture");
    const inc = store.incidents(id)[0].data;
    expect(inc.location.timezone).toBe("Asia/Tokyo");
    // Reference time is 00:30 UTC on 10 Dec = 09:30 in Tokyo, so “esta mañana” is 10 Dec in Tokyo.
    expect(inc.eventTime).toMatchObject({ value: "2026-12-10", partOfDay: "morning" });
    expect(inc.sourceLanguages).toContain("ja");
  });

  it("rights and pairings follow the precedence rules on the fixture set", () => {
    expect(labelOf("official notice photo")).toMatchObject({ label: "excluded", code: "agency" }); // 11
    expect(labelOf("Dramatic burning train").label).toBe("excluded"); // 17
    expect(labelOf("no author").label).toBe("excluded"); // 13
    expect(labelOf("(NC)").label).toBe("hold");
    expect(labelOf("Hachiko entrance").label).toBe("blue"); // 12
    expect(store.rights(id).some((r) => r.data.label === "link-only")).toBe(true); // 14
    const old = store.assets(id).find((a) => a.data.earliestSeen)!;
    expect(store.pairings(id).filter((p) => p.data.assetId === old.id).every((p) => p.data.verdict === "ineligible" || p.data.role === "context")).toBe(true); // 7
  });

  it("14: the social reference has no media URL or preview and is never proposed", () => {
    const social = store.assets(id).filter((a) => a.data.kind === "social-link");
    expect(social.length).toBeGreaterThan(0);
    for (const s of social) {
      expect(s.data.mediaUrl).toBeNull();
      expect(s.data.previewUrl).toBeNull();
      expect(store.shotChoices(id).some((c) => c.data.assetId === s.id)).toBe(false);
    }
  });

  it("19: three wire copies count as one source family", () => {
    const fams = new Set(store.evidence(id).map((e) => e.data.sourceFamily));
    expect(store.evidence(id).length).toBe(4);
    expect(fams.size).toBe(2);
  });

  it("22: fixture stories refuse live searches; every fixture row is labelled fixture", () => {
    expect(() => startSearchRun(id)).toThrow(/Fixture/);
    expect(store.assets(id).every((a) => a.data.mode === "fixture")).toBe(true);
  });

  it("8 + export: approved archive shots export with credit and FILE IMAGE; unapproved lines are blocked", () => {
    for (const c of store.shotChoices(id)) {
      const p = store.pairings(id).find((x) => x.id === c.data.pairingId);
      if (p && p.data.verdict === "eligible") decide.approve(id, p.id, "Test Editor", null, store.currentRevision(id).id);
    }
    const x = runExport(id, exportReq());
    expect(x.fatal).toEqual([]);
    expect(x.lines.length).toBeGreaterThan(0);
    for (const l of x.lines) {
      expect(l.credit).toBeTruthy();
      expect(l.timing).toEqual({ in: null, out: null });
      if (l.role === "context") expect(l.requiredOverlay).toBe("FILE IMAGE");
      expect(["green", "blue"]).toContain(l.rights.label);
    }
    const manifest = JSON.parse(x.files.manifest);
    // Social references live only in their own list, never as playable media.
    expect(JSON.stringify(manifest.shots)).not.toMatch(/x\.com|twitter|instagram/);
  });

  it("25: switching the reader from Tamil to Urdu adds an RTL edition without a new search", async () => {
    const runs = store.searchRuns(id).length;
    const evidenceIds = store.evidence(id).map((e) => e.id).sort();
    const ta = await fixtureEdition(id, "ta");
    const ur = await fixtureEdition(id, "ur");
    expect(ta.items.length).toBeGreaterThan(0);
    expect(ur.items.length).toBeGreaterThan(0);
    expect(resolveTag("ur")!.script.dir).toBe("rtl");
    expect(store.searchRuns(id).length).toBe(runs);
    expect(store.evidence(id).map((e) => e.id).sort()).toEqual(evidenceIds);
    expect(ur.edition.status).not.toBe("reviewed"); // machine output is never presented as reviewed
  });

  it("32: Urdu subtitles are exported with direction marks; Tamil stays LTR", () => {
    const x = runExport(id, exportReq({ editionTags: ["ta", "ur"] }));
    expect(x.subtitles.ur.dir).toBe("rtl");
    expect(x.subtitles.ta.dir).toBe("ltr");
    if (x.subtitles.ur.srt) expect(x.subtitles.ur.srt).toMatch(/‫|‏|⁧/);
  });

  it("29: a human-authored edition outside the 22 scheduled languages can be reviewed and published", () => {
    const pack = editions.sourcePack(id);
    const texts = Object.fromEntries(pack.map((p) => [p.id, `${p.text} (Tulu draft)`]));
    const saved = editions.saveHumanEdition(id, "tcy", "Fluent Reviewer", texts);
    expect(saved.edition.status).toBe("human-authored");
    expect(saved.edition.tag).toBe("tcy-Knda"); // the script is part of the identity
    const reviewed = editions.reviewEdition(id, saved.edition.tag, "Fluent Reviewer", "I read every line against the source.");
    expect(reviewed.edition.status).toBe("reviewed");
  });

  it("30: an edition without machine coverage is truthfully unavailable", async () => {
    const v = await fixtureEdition(id, "sat");
    expect(v.edition.status).toBe("unavailable");
    expect(v.edition.unavailableReason).toBeTruthy();
  });

  it("15 + 16 + 21: contributor tokens, duplicates, withdrawal and grant scope", () => {
    const target = sentences()[3];
    const aid = contrib.draftAssignment(id, target.id, { gap: "No current photo of the firefighters", proposedUse: "Website story", channels: ["website"], creditSuggestion: "Reader photo", contributorName: "Test Contributor", contributorLanguage: "ja", demo: true });
    const { token } = contrib.createLink(id, aid);
    expect(contrib.resolveToken(token).ok).toBe(true);
    expect(contrib.resolveToken("x".repeat(30)).ok).toBe(false);
    const sub = { kind: "upload" as const, idempotencyKey: "key-12345678", consent: true, channels: ["website"], credit: "T. Contributor", consentLanguage: "ja", file: { name: "p.png", type: "image/png", bytes: PNG } };
    const first = contrib.submitContribution(token, sub);
    expect(first).toMatchObject({ ok: true, duplicate: false });
    expect(contrib.submitContribution(token, sub)).toMatchObject({ ok: true, duplicate: true }); // retry, same key
    expect(contrib.submitContribution(token, { ...sub, idempotencyKey: "key-other-999" })).toMatchObject({ ok: false }); // single use
    const a = store.assignments(id).find((x) => x.id === aid)!.data;
    expect(a.sentenceId).toBe(target.id); // 15: linked to the exact sentence
    contrib.reviewContribution(id, aid, "accepted", "Test Editor", null, null);
    const grant = store.grants(id)[0];
    const asset = store.assets(id).find((x) => x.data.provider === "contributor")!;
    expect(asset.data.mediaUrl ?? "").not.toMatch(/^https?:/); // private storage, not a public URL
    const g = decide.grantForAsset(id, asset.id);
    expect(decideRights(asset.data, { channels: ["website"], modified: false }, g).label).toBe("blue");
    expect(decideRights(asset.data, { channels: ["website", "broadcast"], modified: false }, g).label).not.toBe("blue"); // 21
    contrib.withdrawGrant(id, grant.id, "Contributor asked to withdraw");
    expect(decideRights(asset.data, { channels: ["website"], modified: false }, decide.grantForAsset(id, asset.id)).label).not.toBe("blue");

    const aid2 = contrib.draftAssignment(id, target.id, { gap: "x", proposedUse: "y", channels: ["website"], creditSuggestion: "z", contributorName: "Other", contributorLanguage: "ja", demo: true });
    const l2 = contrib.createLink(id, aid2);
    contrib.withdrawAssignment(id, aid2);
    expect(contrib.resolveToken(l2.token).ok).toBe(false);
  });

  it("9 + 23 + 31: a narrower revision invalidates only affected lines; stale editions block export", async () => {
    const before = store.approvals(id).filter((a) => a.data.status === "active");
    const ta = store.editions(id).find((e) => e.data.tag === "ta");
    expect(ta).toBeTruthy();
    const staleBase = store.currentRevision(id).id;
    // Change the passenger figure only (40.000 → 50.000).
    const r = await reviseScript(id, FIXTURE_SCRIPT_ES.replace("40.000", "50.000"), "Test Editor", "Figure corrected", staleBase);
    const changed = r.changes.filter((c) => c.kind !== "unchanged").map((c) => c.sentenceId);
    expect(changed).toEqual([sentences()[1].id]);
    const after = store.approvals(id).filter((a) => a.data.status === "active");
    // Approvals on unchanged lines survive.
    const untouched = before.filter((b) => !changed.includes(store.pairings(id).find((p) => p.id === b.data.pairingId)?.data.sentenceId ?? ""));
    for (const u of untouched) expect(after.some((a) => a.id === u.id)).toBe(true);
    // The Tamil edition now carries a stale number.
    const tav = editions.getEdition(id, "ta")!;
    expect(tav.items.some((i) => i.stale && i.sentenceId === changed[0])).toBe(true);
    // Stale tab → fatal; requiring the stale edition → affected line blocked.
    expect(runExport(id, exportReq({ clientRevisionId: staleBase })).fatal.length).toBe(1);
    const x = runExport(id, exportReq({ editionTags: ["ta"] }));
    expect(x.subtitles.ta.blockedReason ?? x.blocked.map((b) => b.reasons.join(" ")).join(" ")).toMatch(/stale|changed/i);
  });

  it("9: changing the time phrase invalidates pairings that relied on it", async () => {
    const cur = store.currentRevision(id).data.text;
    const r = await reviseScript(id, cur.replace("esta mañana", "anoche"), "Test Editor", "Time corrected", null);
    expect(r.changes.some((c) => c.kind === "edited")).toBe(true);
    expect(r.effects.every((e) => !e.approvalInvalidated || e.after !== "eligible" || e.newPairingId)).toBe(true);
  });
});
