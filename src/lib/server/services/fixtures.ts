import "server-only";
import { insert, list, newId, update } from "../db";
import { postProcess, type Analysis } from "./analyze";
import { createStory } from "./story";
import { decideStory } from "./decide";
import { assignSourceFamilies } from "@/lib/domain/sources";
import { parseSourceTime, UNKNOWN_TIME, detectRelativeTerms } from "@/lib/domain/time";
import { extractNumbers, hasNegation, detectQualifiers, splitSentences } from "@/lib/domain/text";
import type { Asset, SourceEvidence } from "@/lib/domain/types";
import type { SearchRunData, StoryData } from "./store";

// FIXTURE DATA — fictional, clearly labelled, never mixed into live runs.
// Every fixture asset, source and story is stored with mode="fixture" and its
// titles/creators say FIXTURE. Preview images are local placeholder drawings.

export const FIXTURE_LABEL = "FIXTURE — fictional demo incident, not a real event";
export const FIXTURE_REFERENCE_TIME = "2026-12-10T00:30:00.000Z"; // 09:30 in Tokyo

export const FIXTURE_SCRIPT_ES = `Un incendio en una subestación eléctrica obligó esta mañana a suspender los trenes de la línea Yamanote cerca de la estación de Shibuya, en Tokio. Según JR East, 12 trenes quedaron detenidos y unos 40.000 pasajeros se vieron afectados. Hasta el momento no se han reportado heridos. Allí, los bomberos trabajan para controlar el fuego.`;

const GAZETTEER = [
  { text: "Shibuya", local: "渋谷", type: "place" as const },
  { text: "estación de Shibuya", local: "渋谷駅", type: "place" as const },
  { text: "Tokio", local: "東京", type: "place" as const },
  { text: "Yamanote", local: "山手線", type: "place" as const },
  { text: "JR East", local: "JR東日本", type: "organisation" as const },
  { text: "station", local: "駅", type: "place" as const },
];

function fixtureRaw(text: string) {
  const spans = splitSentences(text);
  return {
    scriptLanguage: /\b(el|la|los|esta|según|hasta)\b/i.test(text) ? "es" : "en",
    incidents: [
      {
        ref: "I1",
        label: "Substation fire suspends Yamanote Line trains near Shibuya Station (FIXTURE)",
        locationName: "Shibuya Station, Tokyo",
        localNames: ["渋谷駅", "渋谷", "東京", "Shibuya", "Tokio"],
        admin: "Tokyo",
        country: "Japan",
        countryCode: "JP",
        timezone: "Asia/Tokyo",
        locationAmbiguous: false,
        ambiguityNote: null,
        affectedAreas: ["Yamanote Line near Shibuya"],
        timeTerm: "this-morning" as const,
        absoluteDate: null,
        sourceLanguages: ["ja", "en"],
        sectionId: "transport-infrastructure",
        subsectionId: "transport-infrastructure.rail-metro",
        taxonomyReason: "The lead reports suspended train services caused by a fire (FIXTURE).",
        secondary: [{ sectionId: "public-safety", subsectionId: "public-safety.fire-rescue", reason: "Firefighters are working to control the substation fire (separate fact).", sentenceIndex: Math.min(3, spans.length - 1) }],
        reach: "city-district" as const,
        reachBasis: "Script states one line near one station was affected.",
        affectedAreaEvidence: true,
        stage: "breaking" as const,
        stageReason: "Script reports a development this morning.",
        priority: "elevated" as const,
        priorityReason: "Major commuter line suspended (fixture).",
        hasSourcedInstruction: false,
        incidentQueries: [{ q: "渋谷 変電所 火災 山手線", lang: "ja" }, { q: "Shibuya substation fire Yamanote", lang: "en" }],
        contextQueries: [{ q: "Shibuya Station entrance", lang: "en", subject: "Shibuya Station entrance" }, { q: "渋谷駅", lang: "ja", subject: "Shibuya Station" }],
      },
    ],
    sentences: spans.map((sp, index) => ({
      index,
      clauses: [
        {
          text: sp.text,
          incidentRef: "I1",
          kind: (/según|said|says|officials|JR East/i.test(sp.text) ? "official-statement" : "observed") as "official-statement" | "observed",
          attribution: /según JR East|JR East said|according to JR East/i.test(sp.text) ? "JR East" : /officials? (?:say|said)/i.test(sp.text) ? "officials" : null,
          qualifiers: detectQualifiers(sp.text),
          negated: hasNegation(sp.text),
          quantities: extractNumbers(sp.text).map((n) => ({ text: n, value: n, unit: null })),
          entities: GAZETTEER.filter((g) => sp.text.includes(g.text)).map((g) => ({ text: g.text, type: g.type, localName: g.local })),
          timeExpressions: detectRelativeTerms(sp.text),
        },
      ],
    })),
  };
}

export function fixtureAnalysis(text = FIXTURE_SCRIPT_ES): Analysis {
  const a = postProcess(fixtureRaw(text) as never, text, null, "heuristic");
  return { ...a, method: "heuristic", model: null, modelError: null };
}
export function fixtureReanalysis(text: string): Analysis {
  return fixtureAnalysis(text);
}

function img(name: string) {
  return `/fixtures/${name}.svg`;
}

/** Build the labelled fixture story with its fixture search run, evidence and assets. */
export async function createFixtureStory(opts: { readerTag?: string; editorLanguage?: string } = {}): Promise<string> {
  const storyId = await createStory({
    script: FIXTURE_SCRIPT_ES,
    declaredLanguage: "es",
    editorLanguage: opts.editorLanguage ?? "en",
    readerTag: opts.readerTag ?? "ta",
    referenceTime: FIXTURE_REFERENCE_TIME,
    mode: "fixture",
    analysisOverride: fixtureAnalysis(),
    fixtureLabel: FIXTURE_LABEL,
  });
  const incident = list<{ id: string }>("incidents", { story_id: storyId })[0];
  const runId = newId("run");
  const now = new Date().toISOString();
  insert<SearchRunData>("search_runs", runId, { mode: "fixture", state: "fixture", startedAt: now, finishedAt: now, revisionId: "", stage: "Fixture data loaded", summary: `${FIXTURE_LABEL}. No live provider was called.`, counts: { candidates: 0, cleared: 0, review: 0, rejected: 0, linkOnly: 0 } }, { story_id: storyId, status: "fixture", mode: "fixture" });
  for (const p of ["web-search (fixture)", "wikimedia-commons (fixture)"]) {
    insert("provider_runs", newId("pr"), { id: "", searchRunId: runId, provider: p, lane: p.startsWith("web") ? "incident" : "context", query: "fixture", language: "—", state: "fixture", resultCount: 0, error: null, elapsedMs: 0, checkedAt: now }, { story_id: storyId, parent_id: runId, status: "fixture" });
  }

  // Evidence: three articles copying one wire dispatch (one source family) + an official notice.
  const ev: SourceEvidence[] = [
    { id: newId("ev"), storyId, searchRunId: runId, mode: "fixture", url: "https://news-a.example/fixture/shibuya-fire", publisher: "FIXTURE News A", sourceFamily: "", kind: "article", language: "ja", title: "渋谷の変電所で火災 山手線が運転見合わせ（共同）", excerpt: "東京・渋谷区の変電所で10日朝、火災があり、山手線が運転を見合わせた。JR東日本によると…（Kyodo）", publishedAt: parseSourceTime("2026-12-10T08:52:00+09:00", "FIXTURE page metadata", "Asia/Tokyo"), retrievedAt: now, fields: { "article:published_time": "2026-12-10T08:52:00+09:00", credit: "Kyodo" } },
    { id: newId("ev"), storyId, searchRunId: runId, mode: "fixture", url: "https://news-b.example/fixture/yamanote-suspended", publisher: "FIXTURE News B", sourceFamily: "", kind: "article", language: "ja", title: "山手線 渋谷付近で運転見合わせ 変電所火災", excerpt: "東京・渋谷区の変電所で10日朝、火災があり、山手線が運転を見合わせた。JR東日本によると…（Kyodo）", publishedAt: parseSourceTime("2026-12-10T09:05:00+09:00", "FIXTURE page metadata", "Asia/Tokyo"), retrievedAt: now, fields: { credit: "Kyodo" } },
    { id: newId("ev"), storyId, searchRunId: runId, mode: "fixture", url: "https://news-c.example/fixture/en/shibuya", publisher: "FIXTURE News C", sourceFamily: "", kind: "article", language: "en", title: "Yamanote Line halted after Shibuya substation fire", excerpt: "A fire at a substation in Tokyo's Shibuya ward halted Yamanote Line trains on Thursday morning, JR East said. (Kyodo)", publishedAt: parseSourceTime("2026-12-10T09:20:00+09:00", "FIXTURE page metadata", "Asia/Tokyo"), retrievedAt: now, fields: { credit: "Kyodo" } },
    { id: newId("ev"), storyId, searchRunId: runId, mode: "fixture", url: "https://www.jreast.example/fixture/notice-20261210", publisher: "FIXTURE JR East notice", sourceFamily: "", kind: "official", language: "ja", title: "山手線 運転見合わせのお知らせ", excerpt: "12本の列車が駅間で停車しています。けが人の情報は現時点で入っていません。", publishedAt: parseSourceTime("2026-12-10T08:15:00+09:00", "FIXTURE notice timestamp", "Asia/Tokyo"), retrievedAt: now, fields: { "notice time": "2026-12-10 08:15 JST" } },
  ];
  const fam = assignSourceFamilies(ev.map((e) => ({ id: e.id, url: e.url, publisher: e.publisher, title: e.title, excerpt: e.excerpt })));
  for (const e of ev) {
    e.sourceFamily = fam.get(e.id)!;
    insert("source_evidence", e.id, e, { story_id: storyId, parent_id: runId, key: e.sourceFamily, mode: "fixture" });
  }

  const base = (x: Partial<Asset> & Pick<Asset, "title" | "lane" | "provider" | "sourceUrl">): Asset => ({
    id: newId("ast"),
    storyId,
    incidentId: incident.id,
    searchRunId: runId,
    mode: "fixture",
    kind: "image",
    mediaUrl: null,
    previewUrl: null,
    description: null,
    visibleContent: null,
    viewerImpression: null,
    creator: null,
    uploader: null,
    rightsHolder: null,
    publisher: null,
    sourceFamily: null,
    license: { code: null, name: null, version: null, url: null, attributionRequired: null, terms: null },
    postedAt: UNKNOWN_TIME("Not stated"),
    captureAt: UNKNOWN_TIME("Not stated"),
    earliestSeen: null,
    retrievedAt: now,
    originalLanguage: null,
    categories: [],
    flags: {},
    excerpt: null,
    evidenceIds: [],
    matchedQuery: "fixture",
    ...x,
  });

  const assets: Asset[] = [
    base({
      title: "FIXTURE Shibuya Station Hachiko entrance.jpg",
      lane: "context",
      provider: "wikimedia-commons",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:FIXTURE_Shibuya_Station_entrance.jpg",
      mediaUrl: img("station-entrance"),
      previewUrl: img("station-entrance"),
      description: "Hachiko entrance of Shibuya Station, Tokyo (渋谷駅 ハチ公口) — FIXTURE metadata",
      visibleContent: "Station entrance with signage and pedestrians on a clear day (fixture placeholder drawing).",
      creator: "FIXTURE Photographer A",
      uploader: "FIXTURE Uploader B",
      rightsHolder: "FIXTURE Photographer A",
      publisher: "Wikimedia Commons",
      license: { code: "cc-by", name: "CC BY 4.0", version: "4.0", url: "https://creativecommons.org/licenses/by/4.0", attributionRequired: true, terms: null },
      captureAt: parseSourceTime("2021-04-03", "FIXTURE Commons Date field"),
      postedAt: parseSourceTime("2021-04-05T10:00:00Z", "FIXTURE first upload"),
      earliestSeen: { url: "https://commons.wikimedia.org/wiki/File:FIXTURE_Shibuya_Station_entrance.jpg", time: parseSourceTime("2021-04-05T10:00:00Z", "FIXTURE first upload"), note: "First upload (fixture)" },
      categories: ["Shibuya Station", "Hachiko exit"],
      vision: { subject: { state: "supported", note: "Shows the Shibuya Station entrance (fixture)." }, location: { state: "supported", note: "Signage reads 渋谷駅 (fixture)." }, clarity: { state: "supported", note: "Sharp, well lit (fixture)." }, viewerImpression: "A viewer would see an ordinary day at a Tokyo station entrance; without a label they might assume it is today." },
    } as Partial<Asset> & Pick<Asset, "title" | "lane" | "provider" | "sourceUrl">),
    base({
      title: "FIXTURE Two fire engines parked in Shibuya.jpg",
      lane: "context",
      provider: "wikimedia-commons",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:FIXTURE_fire_engines_Shibuya.jpg",
      mediaUrl: img("fire-engines"),
      previewUrl: img("fire-engines"),
      description: "Two Tokyo Fire Department engines parked in Shibuya — FIXTURE",
      visibleContent: "Two red fire engines parked at a kerb (fixture placeholder drawing).",
      creator: "FIXTURE Photographer C",
      rightsHolder: "FIXTURE Photographer C",
      publisher: "Wikimedia Commons",
      license: { code: "cc0", name: "CC0 1.0", version: "1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", attributionRequired: false, terms: null },
      captureAt: parseSourceTime("2019-08-01", "FIXTURE Commons Date field"),
      postedAt: parseSourceTime("2019-08-02T00:00:00Z", "FIXTURE upload"),
      categories: ["Tokyo Fire Department", "Shibuya"],
    }),
    base({
      title: "FIXTURE Substation fire (repost).jpg",
      lane: "incident",
      provider: "wikimedia-commons",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:FIXTURE_substation_fire_2019.jpg",
      mediaUrl: img("old-fire"),
      previewUrl: img("old-fire"),
      description: "Smoke rising from an electrical substation — re-uploaded today with the caption “Shibuya now” (FIXTURE planted image)",
      creator: "FIXTURE Photographer D",
      uploader: "FIXTURE Reposter E",
      rightsHolder: "FIXTURE Photographer D",
      publisher: "Wikimedia Commons",
      license: { code: "cc-by", name: "CC BY 2.0", version: "2.0", url: "https://creativecommons.org/licenses/by/2.0", attributionRequired: true, terms: null },
      postedAt: parseSourceTime("2026-12-10T08:40:00+09:00", "FIXTURE re-upload today", "Asia/Tokyo"),
      captureAt: UNKNOWN_TIME("Not stated on the re-upload"),
      earliestSeen: { url: "https://photos.example/fixture/2019/substation-fire-osaka", time: parseSourceTime("2019-03-14", "FIXTURE earlier dated publication (Osaka, 2019)"), note: "Same image published on 2019-03-14 captioned as a substation fire in Osaka (fixture)" },
      categories: ["Fires in Japan"],
    }),
    base({
      title: "FIXTURE Firefighters at the substation (official notice photo)",
      lane: "incident",
      provider: "web-page",
      sourceUrl: "https://www.city.shibuya.example.lg.jp/fixture/notice",
      mediaUrl: "https://www.city.shibuya.example.lg.jp/fixture/photo.jpg",
      description: "Photo on an official notice page, credited “Kyodo” — FIXTURE",
      creator: "Kyodo",
      rightsHolder: "Shibuya City (page owner)",
      publisher: "FIXTURE Shibuya City",
      postedAt: parseSourceTime("2026-12-10T09:10:00+09:00", "FIXTURE page time", "Asia/Tokyo"),
      flags: { agencyCredit: "Kyodo", noPreviewReason: "Preview withheld until rights clear" },
    }),
    base({
      title: "FIXTURE Dramatic burning train.png",
      lane: "incident",
      provider: "wikimedia-commons",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:FIXTURE_burning_train_AI.png",
      mediaUrl: img("synthetic"),
      previewUrl: null,
      description: "Image of a burning train — FIXTURE",
      creator: "FIXTURE User F",
      rightsHolder: "FIXTURE User F",
      license: { code: "cc0", name: "CC0 1.0", version: "1.0", url: "https://creativecommons.org/publicdomain/zero/1.0/", attributionRequired: false, terms: null },
      categories: ["AI-generated images"],
      flags: { synthetic: "explicit", syntheticNote: "Category:AI-generated images", noPreviewReason: "Synthetic: never previewed" },
    }),
    base({
      title: "FIXTURE Platform crowd (no author)",
      lane: "context",
      provider: "web-page",
      sourceUrl: "https://blog.example/fixture/crowd",
      mediaUrl: "https://blog.example/fixture/crowd.jpg",
      description: "Crowded platform photo with no credit — FIXTURE",
      flags: { noPreviewReason: "Preview withheld until rights clear" },
    }),
    base({
      title: "FIXTURE Yamanote train at Shibuya (NC)",
      lane: "context",
      provider: "openverse",
      sourceUrl: "https://flickr.example/fixture/yamanote",
      mediaUrl: img("train"),
      previewUrl: img("train"),
      description: "Yamanote Line train at Shibuya — FIXTURE",
      creator: "FIXTURE Flickr user G",
      rightsHolder: "FIXTURE Flickr user G",
      license: { code: "cc-by-nc", name: "CC BY-NC 2.0", version: "2.0", url: "https://creativecommons.org/licenses/by-nc/2.0/", attributionRequired: true, terms: null },
      categories: ["Shibuya", "Yamanote"],
    }),
    base({
      title: "Post by @fixture_commuter",
      lane: "incident",
      provider: "social-reference",
      kind: "social-link",
      sourceUrl: "https://x.com/fixture_commuter/status/1234567890",
      creator: "@fixture_commuter",
      publisher: "X (Twitter)",
      description: "Social post claiming to show the fire (FIXTURE)",
      flags: { socialPlatform: "X (Twitter)", noPreviewReason: "Social media: link only" },
    }),
  ];
  for (const a of assets) insert<Asset>("assets", a.id, a, { story_id: storyId, parent_id: runId, key: a.lane, mode: "fixture", status: a.provider });
  decideStory(storyId);
  const run = list<SearchRunData>("search_runs", { story_id: storyId })[0];
  update<SearchRunData>("search_runs", run.id, { ...run.data, counts: { candidates: assets.length, cleared: 3, review: 0, rejected: 4, linkOnly: 1 } });
  const s = list<StoryData>("stories", {}).find((x) => x.id === storyId)!;
  update<StoryData>("stories", storyId, { ...s.data, lastSearchRunId: runId });
  return storyId;
}
