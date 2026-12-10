// Deterministic editorial rules. Expected results are written from the spec,
// not from model output. Case numbers refer to the acceptance list.
import { describe, expect, it } from "vitest";
import { asset, claim, incident, t } from "./helpers";
import { decideRights, decideContributor, socialPlatform, type GrantView } from "@/lib/domain/rights";
import { evaluatePairing, locationMatch } from "@/lib/domain/pairing";
import { gateExport, labelSurvivesCrop, type ShotCandidate } from "@/lib/domain/export";
import { reachFromEvidence, validatePriority, coerceTaxonomy } from "@/lib/domain/taxonomy";
import { resolveRelative, refineWithClockTime, dateIn, relationToIncidentDate, detectOldPictureWording } from "@/lib/domain/time";
import { splitSentences, extractNumbers, evidenceDemandingWords } from "@/lib/domain/text";
import { alignSentences, affectedSentenceIds } from "@/lib/domain/revisions";
import { assignSourceFamilies, countIndependentFamilies } from "@/lib/domain/sources";
import { checkTranslation, statusAfterChecks, type SourceFacts } from "@/lib/domain/translation";
import { resolveTag, searchLanguages, EIGHTH_SCHEDULE_CODES, LANGUAGES } from "@/lib/domain/languages";
import { broaden } from "@/lib/server/services/search";
import { gateLocation, heuristicAnalysis } from "@/lib/server/services/analyze";

const INC = incident();
const pair = (a: ReturnType<typeof asset>, text: string, claims = [claim(text)]) =>
  evaluatePairing({ id: "pd_t", storyId: "sty_t", revisionId: "rev_t", sentenceId: "sen_t", clauseId: "sen_t.c0", clauseText: text, claims, incident: INC, asset: a });

describe("taxonomy, reach and geography", () => {
  it("1: a local fire plus a traffic diversion → fire primary, road restrictions secondary", () => {
    const a = heuristicAnalysis("A fire broke out at a warehouse in Pune this morning. Traffic on the highway was diverted for three hours.", null);
    const inc = a.incidents[0];
    expect(inc.primary.subsectionId).toBe("public-safety.fire-rescue");
    expect(inc.secondary.map((s) => s.subsectionId)).toContain("transport-infrastructure.road-restrictions");
  });
  it("2: a later bulletin about reopened roads changes the lead desk", () => {
    const a = heuristicAnalysis("Roads around the Pune warehouse have reopened and traffic is moving normally. The fire was put out yesterday.", null);
    expect(a.incidents[0].primary.subsectionId).toBe("transport-infrastructure.road-restrictions");
    expect(a.incidents[0].stage).toBe("follow-up");
  });
  it("3: national coverage of a local outage does not inflate the affected area", () => {
    expect(reachFromEvidence({ proposed: "national", affectedAreaEvidence: false, basis: "Covered by national channels" }).reach).toBe("unknown");
    expect(reachFromEvidence({ proposed: "city-district", affectedAreaEvidence: true, basis: "Two wards named" }).reach).toBe("city-district");
  });
  it("4: an upcoming weather warning stays distinct from observed flooding", () => {
    const a = heuristicAnalysis("The weather office issued an orange alert for heavy rain tomorrow. Streets in Kochi were flooded this morning.", null);
    const kinds = a.sentences.map((s) => s.clauses[0].kind);
    expect(kinds[0]).toBe("forecast");
    expect(kinds[1]).toBe("observed");
  });
  it("5: similarly named places do not cross-match an asset", () => {
    const a = asset({ title: "File:Springfield, Massachusetts skyline.jpg", categories: ["Springfield, Massachusetts"] });
    expect(locationMatch(a, ["Springfield, Illinois"]).state).not.toBe("supported");
    expect(locationMatch(a, ["Springfield, Massachusetts"]).state).toBe("supported");
  });
  it("6: “Central Station” with no city stays ambiguous and its time is not resolved", () => {
    const g = gateLocation({ name: "Central Station", localNames: [], admin: null, country: null, countryCode: null, timezone: "Asia/Kolkata", ambiguous: false, ambiguityNote: null });
    expect(g.ambiguous).toBe(true);
    expect(g.timezone).toBeNull();
    expect(resolveRelative("this-morning", "2026-12-10T03:00:00Z", g.timezone).value).toBeNull();
  });
  it("invalid desk pairs fall back to insufficient evidence; urgent needs a sourced instruction", () => {
    expect(coerceTaxonomy("sport", "sport.made-up-subsection").subsectionId).toBe("other.insufficient-evidence");
    // A valid subsection carries its own desk, and the correction is flagged.
    expect(coerceTaxonomy("sport", "public-safety.fire-rescue")).toMatchObject({ sectionId: "public-safety", coerced: true });
    expect(validatePriority("urgent", "Looks serious", false).priority).not.toBe("urgent");
  });
  it("20: a barricade at one entrance cannot establish a district-wide closure", () => {
    const a = asset({ lane: "incident", provider: "web-page", title: "Barricade at the east entrance", postedAt: t("2026-12-10T09:00:00+09:00", "page", "Asia/Tokyo") });
    const p = pair(a, "Police closed the entire Shibuya district this morning.");
    expect(p.dims.action.state).not.toBe("supported");
    expect(p.verdict).not.toBe("eligible");
  });
});

describe("time", () => {
  it("24: relative time resolves in the incident's zone, not the newsroom's (UTC date differs)", () => {
    const v = resolveRelative("this-morning", "2026-12-09T23:30:00Z", "Asia/Tokyo");
    expect(v.value).toBe("2026-12-10");
    expect(v.partOfDay).toBe("morning");
  });
  it("a clock time in the lead sharpens the time; approximate wording keeps hour precision", () => {
    const base = resolveRelative("today", "2026-12-10T05:00:00Z", "Asia/Seoul");
    expect(refineWithClockTime(base, "A car caught fire shortly before 1 p.m. today.")).toMatchObject({ value: "2026-12-10T13:00", precision: "hour" });
    expect(refineWithClockTime(base, "Fire broke out at 12:50 near the gate.")).toMatchObject({ value: "2026-12-10T12:50", precision: "minute" });
  });
  it("27: two incidents in different zones keep independent local dates", () => {
    const ref = "2026-12-10T20:00:00Z";
    expect(resolveRelative("today", ref, "Asia/Kolkata").value).toBe("2026-12-11");
    expect(resolveRelative("today", ref, "America/New_York").value).toBe("2026-12-10");
  });
  it("28: a reader's display zone does not change the identified event date", () => {
    const ev = resolveRelative("this-morning", "2026-12-09T23:30:00Z", "Asia/Tokyo");
    expect(dateIn(ev, "America/Los_Angeles")).toBe("2026-12-10");
    expect(ev.value).toBe("2026-12-10");
  });
  it("sentences split correctly around a.m./p.m. and in other scripts", () => {
    expect(splitSentences("A car caught fire shortly before 1 p.m. today. The driver was hurt.").map((s) => s.text)).toEqual(["A car caught fire shortly before 1 p.m. today.", "The driver was hurt."]);
    expect(splitSentences("आग लग गई। कोई घायल नहीं हुआ।")).toHaveLength(2);
  });
  it("numbers normalise across separators and digit systems", () => {
    expect(extractNumbers("40.000 pasajeros")).toEqual(["40000"]);
    expect(extractNumbers("১২ জন")).toEqual(["12"]);
    expect(evidenceDemandingWords("The fire was put out by 1:16 p.m.").find((w) => w.needs === "count")).toBeUndefined();
  });
});

describe("rights precedence", () => {
  it("12: a CC BY image is blue with a TASL credit and licence link", () => {
    const r = decideRights(asset({ title: "File:Shibuya Station.jpg", creator: "Jane Doe" }));
    expect(r.label).toBe("blue");
    expect(r.credit).toContain("Jane Doe");
    expect(r.credit).toContain("https://creativecommons.org/licenses/by/4.0");
  });
  it("CC0 is green; NC and ND are held; share-alike carries a condition", () => {
    expect(decideRights(asset({ license: { code: "cc0", name: "CC0", version: "1.0", url: null, attributionRequired: false, terms: null } })).label).toBe("green");
    expect(decideRights(asset({ license: { code: "cc-by-nc", name: "CC BY-NC 2.0", version: "2.0", url: null, attributionRequired: true, terms: null } })).label).toBe("hold");
    expect(decideRights(asset({ license: { code: "cc-by-nd", name: "CC BY-ND 2.0", version: "2.0", url: null, attributionRequired: true, terms: null } })).label).toBe("hold");
    expect(decideRights(asset({ license: { code: "cc-by-sa", name: "CC BY-SA 4.0", version: "4.0", url: null, attributionRequired: true, terms: null } })).conditions.join(" ")).toMatch(/share-alike/i);
  });
  it("11: an official page crediting an excluded agency cannot clear the agency image", () => {
    const r = decideRights(asset({ provider: "web-page", lane: "incident", sourceUrl: "https://www.city.example.lg.jp/notice", creator: "Kyodo", rightsHolder: "City (page owner)", license: { code: null, name: null, version: null, url: null, attributionRequired: null, terms: null }, flags: { agencyCredit: "Kyodo" } }));
    expect(r.label).toBe("excluded");
    expect(r.code).toBe("agency");
  });
  it("13: missing ownership excludes; contradictory rights evidence holds; both block export", () => {
    const none = asset({ creator: null, rightsHolder: null, license: { code: null, name: null, version: null, url: null, attributionRequired: null, terms: null }, provider: "web-page" });
    expect(decideRights(none).label).toBe("excluded");
    const conflict = asset({ flags: { ownershipConflict: "Two different photographers claim it" } });
    expect(decideRights(conflict).label).toBe("hold");
    const shot = (a: ReturnType<typeof asset>): ShotCandidate => ({ order: 1, asset: a, pairing: { ...pair(a, "Shibuya Station."), revisionId: "rev_t" }, approval: null, grant: null, settings: { aspect: "16:9", labelAnchor: "frame-bottom-left" }, captions: [] });
    const g = gateExport([shot(none), shot(conflict)], { storyId: "s", currentRevisionId: "rev_t", clientRevisionId: null, channels: ["website"], includeReviewedYellow: false, receiverPreservesOverlays: true, requireEditionTags: [], now: new Date() });
    expect(g.lines).toHaveLength(0);
    expect(g.blocked.every((b) => b.reasons.some((r) => r.startsWith("Rights:")))).toBe(true);
  });
  it("14: social URLs are link-only and recognised without any fetch", () => {
    expect(socialPlatform("https://x.com/someone/status/1")).toBeTruthy();
    expect(socialPlatform("https://www.instagram.com/p/abc")).toBeTruthy();
    const r = decideRights(asset({ provider: "social-reference", kind: "social-link", sourceUrl: "https://x.com/someone/status/1", mediaUrl: null, previewUrl: null }));
    expect(r.label).toBe("link-only");
  });
  it("17: explicit synthetic imagery is rejected; missing credentials alone invent no authenticity score", () => {
    expect(decideRights(asset({ flags: { synthetic: "explicit" } })).label).toBe("excluded");
    const plain = decideRights(asset());
    expect(`${plain.reason} ${plain.basis.join(" ")}`).not.toMatch(/\d+\s?%|authentic|probability/i);
  });
  it("21: changing the publication channel rechecks a contributor's scoped grant", () => {
    const grant: GrantView = { id: "g", status: "active", channels: ["website"], geography: "all", expiresAt: null, allowEdits: false, credit: "A. Contributor", storyId: "sty_t", consentText: "…" };
    const a = asset({ provider: "contributor", lane: "incident", license: { code: null, name: "Story-scoped", version: null, url: null, attributionRequired: true, terms: null } });
    expect(decideContributor(a, { channels: ["website"], modified: false }, grant).label).toBe("blue");
    expect(decideContributor(a, { channels: ["website", "social-video"], modified: false }, grant).label).not.toBe("blue");
    expect(decideContributor(a, { channels: ["website"], modified: true }, grant).label).not.toBe("blue");
    expect(decideContributor(a, { channels: ["website"], modified: false }, { ...grant, status: "withdrawn" }).label).not.toBe("blue");
    expect(decideContributor(a, { channels: ["website"], modified: false }, { ...grant, expiresAt: "2020-01-01T00:00:00Z" }).label).not.toBe("blue");
  });
});

describe("pairing", () => {
  it("7: a current repost of an older image fails as current footage once the dated original is found", () => {
    const a = asset({ lane: "incident", postedAt: t("2026-12-10T08:40:00+09:00", "re-upload", "Asia/Tokyo"), earliestSeen: { url: "https://photos.example/2019", time: t("2019-03-14", "earlier publication"), note: "2019" } });
    const p = pair(a, "Smoke rose over the substation this morning.");
    expect(p.verdict).toBe("ineligible");
    expect(p.dims.date.state).toBe("contradicted");
    expect(relationToIncidentDate(a.earliestSeen!.time, "2026-12-10", "Asia/Tokyo")).toBe("before");
  });
  it("7b: a same-day page picture captioned 'file photo' or 'representative image' fails as current footage", () => {
    for (const cap of ["Firefighters at the scene. (File photo)", "Representative image", "प्रतीकात्मक तस्वीर", "Fire tenders outside the depot in 2019"]) {
      const a = asset({ lane: "incident", provider: "web-page", description: cap, postedAt: t("2026-12-10T09:00:00+09:00", "page", "Asia/Tokyo") });
      const p = pair(a, "Smoke rose over the substation this morning.");
      expect(p.verdict, cap).toBe("ineligible");
      expect(p.dims.date.state, cap).toBe("contradicted");
    }
    // A headline recalling an earlier year is not enough on its own; and context use is unaffected.
    expect(detectOldPictureWording("2026-12-10", null, "Worst fire since 2019 hits market")).toBeNull();
    const ctx = asset({ title: "File:Shibuya Station Hachiko exit.jpg", description: "Archive photo of the exit", categories: ["Shibuya Station"], captureAt: t("2021-04-03", "Commons") });
    expect(pair(ctx, "Trains near Shibuya Station were suspended this morning.").verdict).toBe("eligible");
  });
  it("8: an eligible archive location shot carries the credit and a persistent FILE IMAGE label", () => {
    const a = asset({ title: "File:Shibuya Station Hachiko exit.jpg", categories: ["Shibuya Station"], captureAt: t("2021-04-03", "Commons") });
    const p = pair(a, "Trains near Shibuya Station were suspended this morning.");
    expect(p.verdict).toBe("eligible");
    expect(p.requiredLabel).toBe("FILE IMAGE");
    const g = gateExport(
      [{ order: 1, asset: a, pairing: p, approval: { id: "ap", pairingId: p.id, revisionId: "rev_t", assetId: a.id, status: "active", approvedBy: "Ed", approvedAt: "2026-12-10T01:00:00Z", rationale: null }, grant: null, settings: { aspect: "16:9", labelAnchor: "frame-bottom-left" }, captions: [] }],
      { storyId: "s", currentRevisionId: "rev_t", clientRevisionId: "rev_t", channels: ["website"], includeReviewedYellow: false, receiverPreservesOverlays: true, requireEditionTags: [], now: new Date() },
    );
    expect(g.lines).toHaveLength(1);
    expect(g.lines[0].requiredOverlay).toBe("FILE IMAGE");
    expect(g.lines[0].credit).toContain("creativecommons.org/licenses/by/4.0");
    expect(g.lines[0].timing).toEqual({ in: null, out: null });
  });
  it("a caption never adds the incident's place unless the picture's own metadata supports it", () => {
    const p = pair(asset({ title: "File:Kiev Merchant Assembly before 1905.png", captureAt: t("1905", "Commons") }), "A car caught fire at Shibuya Station this morning.");
    expect(p.caption).not.toContain("Shibuya");
    expect(p.verdict).not.toBe("eligible");
  });
  it("10: two vehicles in the picture vs a sourced “eight were dispatched” is not a contradiction", () => {
    const text = "Eight fire engines were dispatched to Shibuya Station, officials said.";
    const p = pair(asset({ title: "File:Two fire engines at Shibuya Station.jpg", categories: ["Shibuya Station"], visibleContent: "Two fire engines" }), text, [claim(text, { attribution: "officials", kind: "official-statement" })]);
    expect(Object.values(p.dims).some((d) => d.state === "contradicted")).toBe(false);
    expect(p.requiredWords.find((w) => w.needs === "count")?.state).toBe("not-required");
  });
  it("9: a stale pairing (earlier revision) is blocked at export; so is a stale browser tab", () => {
    const a = asset({ title: "File:Shibuya Station.jpg", categories: ["Shibuya Station"] });
    const p = { ...pair(a, "Shibuya Station."), revisionId: "rev_old" };
    const appr = { id: "ap", pairingId: p.id, revisionId: "rev_old", assetId: a.id, status: "active" as const, approvedBy: "Ed", approvedAt: "x", rationale: null };
    const g = gateExport([{ order: 1, asset: a, pairing: p, approval: appr, grant: null, settings: { aspect: "16:9", labelAnchor: "frame-bottom-left" }, captions: [] }], { storyId: "s", currentRevisionId: "rev_new", clientRevisionId: "rev_old", channels: ["website"], includeReviewedYellow: false, receiverPreservesOverlays: true, requireEditionTags: [], now: new Date() });
    expect(g.fatal.length).toBe(1);
    expect(g.lines).toHaveLength(0);
    expect(g.blocked[0].reasons.join(" ")).toMatch(/earlier script revision/);
  });
  it("a crop that removes the archive label blocks export; the safe-centre anchor survives", () => {
    expect(labelSurvivesCrop("9:16", "frame-bottom-left")).toBe(false);
    expect(labelSurvivesCrop("9:16", "safe-center")).toBe(true);
    expect(labelSurvivesCrop("16:9", "frame-bottom-left")).toBe(true);
  });
});

describe("revisions and sources", () => {
  it("edits keep sentence ids; an edited line and an anaphoric follower are affected; others are not", () => {
    let k = 0;
    const id = () => `n${k++}`;
    const first = alignSentences([], "A fire broke out at Shibuya Station this morning. Firefighters are there now. Trains resumed at noon.", id).sentences;
    const r = alignSentences(first, "A fire broke out at Shibuya Station last night. Firefighters are there now. Trains resumed at noon.", id);
    expect(r.sentences.map((s) => s.id)).toEqual(first.map((s) => s.id));
    const affected = affectedSentenceIds(r.changes);
    expect(affected).toContain(first[0].id);
    expect(affected).toContain(first[1].id); // "there" refers back to the changed line
    expect(affected).not.toContain(first[2].id);
  });
  it("19: syndicated reports form one source family; an independent report is separate", () => {
    const fam = assignSourceFamilies([
      { id: "a", url: "https://a.example/1", publisher: "A", title: "Fire at substation", excerpt: "A fire at a substation halted trains, JR East said. (Kyodo)" },
      { id: "b", url: "https://b.example/2", publisher: "B", title: "Trains halted", excerpt: "A fire at a substation halted trains, JR East said. (Kyodo)" },
      { id: "c", url: "https://c.example/3", publisher: "C", title: "Our reporter at the scene", excerpt: "Our reporter saw smoke above the station and spoke to commuters." },
    ]);
    expect(fam.get("a")).toBe(fam.get("b"));
    expect(fam.get("c")).not.toBe(fam.get("a"));
    expect(countIndependentFamilies(fam.values())).toBe(2);
  });
  it("broadened archive queries always keep the incident's place", () => {
    const b = broaden("National Assembly Seoul main gate", "National Assembly gate", ["Seoul", "서울"]);
    expect(b.length).toBeGreaterThan(0);
    for (const q of b) expect(q).toMatch(/Seoul|서울/);
  });
});

describe("translation checks (machine output is never 'reviewed')", () => {
  const facts = (text: string, x: Partial<SourceFacts> = {}): SourceFacts => ({ text, numbers: extractNumbers(text), names: [], negated: false, qualifiers: [], attribution: null, kind: "observed", units: [], timeWords: [], ...x });
  it("26: Hindi keeps negation and “so far”; dropping either fails", () => {
    const src = facts("No injuries have been reported so far.", { negated: true, qualifiers: ["so-far"] });
    const good = checkTranslation(src, "अब तक किसी के घायल होने की सूचना नहीं है।");
    expect(good.every((c) => c.ok !== false)).toBe(true);
    expect(statusAfterChecks(good)).toBe("awaiting-review");
    const bad = checkTranslation(src, "किसी के घायल होने की सूचना है।");
    expect(bad.find((c) => c.id === "negation")?.ok).toBe(false);
    expect(bad.find((c) => c.id === "qualifiers")?.ok).toBe(false);
    expect(statusAfterChecks(bad)).toBe("machine-draft");
  });
  it("26: Kannada keeps attribution; a changed number fails", () => {
    const src = facts("12 trains were stopped, JR East said.", { attribution: "JR East" });
    const ok = checkTranslation(src, "12 ರೈಲುಗಳನ್ನು ನಿಲ್ಲಿಸಲಾಗಿದೆ ಎಂದು JR East ಹೇಳಿದೆ.", { attributionMarker: "JR East" });
    expect(ok.every((c) => c.ok !== false)).toBe(true);
    const wrong = checkTranslation(src, "15 ರೈಲುಗಳನ್ನು ನಿಲ್ಲಿಸಲಾಗಿದೆ ಎಂದು JR East ಹೇಳಿದೆ.", { attributionMarker: "JR East" });
    expect(wrong.find((c) => c.id === "numbers")?.ok).toBe(false);
  });
  it("inflected names pass; a negation found only by back-translation needs a person, not a pass", () => {
    const src = facts("A car caught fire in Seoul.", { names: ["Seoul"] });
    const r = checkTranslation(src, "சியோலில் ஒரு கார் தீப்பிடித்தது.", { names: [{ original: "Seoul", rendered: "சியோல்" }] });
    expect(r.find((c) => c.id === "names")?.ok).toBe(true);
    const neg = checkTranslation(facts("Officials have not confirmed it.", { negated: true }), "அதிகாரிகள் அதை உறுதிப்படுத்தினர் என்பது தெரியாது", { backTranslation: "It is not known whether officials confirmed it." });
    expect(neg.find((c) => c.id === "negation")?.ok).toBeNull();
  });
});

describe("languages", () => {
  it("covers all 22 Eighth Schedule languages, with scripts as separate choices", () => {
    expect(EIGHTH_SCHEDULE_CODES).toHaveLength(22);
    expect(LANGUAGES.find((l) => l.code === "sat")!.scripts.length).toBeGreaterThan(1);
    expect(resolveTag("ur")!.script.dir).toBe("rtl");
    expect(resolveTag("ta")!.script.dir).toBe("ltr");
  });
  it("finds languages by native name and alternate spelling", () => {
    expect(searchLanguages("தமிழ்")[0].code).toBe("ta");
    expect(searchLanguages("oriya")[0].code).toBe("or");
    expect(searchLanguages("tulu")[0].code).toBe("tcy");
  });
});
