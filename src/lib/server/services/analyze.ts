import "server-only";
import { refineWithClockTime } from "@/lib/domain/time";
import { z } from "zod";
import { generateJson, UNTRUSTED_RULES } from "../providers/gemini";
import { detectQualifiers, extractNumbers, hasAttribution, hasNegation, splitSentences } from "@/lib/domain/text";
import { coerceTaxonomy, PRIORITIES, REACH, reachFromEvidence, STAGES, TAXONOMY, validatePriority, type Priority, type Reach, type Stage } from "@/lib/domain/taxonomy";
import { detectRelativeTerms, isValidTimeZone, RELATIVE_TERMS, resolveRelative, type RelativeTerm } from "@/lib/domain/time";
import type { ClaimKind, Entity, Quantity } from "@/lib/domain/types";

// Story understanding: model proposes, deterministic code validates.
//  - Sentence spans come from code, not the model.
//  - Clause texts must be exact substrings, or fall back to the whole sentence.
//  - Taxonomy IDs must exist and be a valid parent/child pair.
//  - Relative time resolves in code, in the incident timezone.
//  - Qualifiers/negation/numbers are unioned with deterministic detection.

const CLAIM_KINDS = ["observed", "official-statement", "witness", "allegation", "forecast", "scheduled", "inference"] as const;

const ModelOut = z.object({
  scriptLanguage: z.string().min(2).max(12),
  incidents: z
    .array(
      z.object({
        ref: z.string(),
        label: z.string(),
        locationName: z.string().nullable(),
        localNames: z.array(z.string()).default([]),
        admin: z.string().nullable().default(null),
        country: z.string().nullable().default(null),
        countryCode: z.string().nullable().default(null),
        timezone: z.string().nullable(),
        locationAmbiguous: z.boolean(),
        ambiguityNote: z.string().nullable().default(null),
        affectedAreas: z.array(z.string()).default([]),
        timeTerm: z.enum(RELATIVE_TERMS),
        absoluteDate: z.string().nullable().default(null),
        sourceLanguages: z.array(z.string()).min(1),
        sectionId: z.string(),
        subsectionId: z.string(),
        taxonomyReason: z.string(),
        secondary: z.array(z.object({ sectionId: z.string(), subsectionId: z.string(), reason: z.string(), sentenceIndex: z.number().int() })).default([]),
        reach: z.enum(REACH),
        reachBasis: z.string(),
        affectedAreaEvidence: z.boolean(),
        stage: z.enum(STAGES),
        stageReason: z.string(),
        priority: z.enum(PRIORITIES),
        priorityReason: z.string().nullable(),
        hasSourcedInstruction: z.boolean(),
        incidentQueries: z.array(z.object({ q: z.string(), lang: z.string() })).max(6),
        contextQueries: z.array(z.object({ q: z.string(), lang: z.string(), subject: z.string() })).max(6),
      }),
    )
    .min(1)
    .max(4),
  sentences: z.array(
    z.object({
      index: z.number().int(),
      clauses: z.array(
        z.object({
          text: z.string(),
          incidentRef: z.string().nullable(),
          kind: z.enum(CLAIM_KINDS),
          attribution: z.string().nullable(),
          qualifiers: z.array(z.string()).default([]),
          negated: z.boolean(),
          quantities: z.array(z.object({ text: z.string(), value: z.string(), unit: z.string().nullable() })).default([]),
          entities: z.array(z.object({ text: z.string(), type: z.enum(["person", "organisation", "place", "object", "event", "other"]), localName: z.string().nullable().default(null) })).default([]),
          timeExpressions: z.array(z.object({ text: z.string(), term: z.enum(RELATIVE_TERMS) })).default([]),
        }),
      ),
    }),
  ),
});
type ModelOutT = z.infer<typeof ModelOut>;

const JSON_SCHEMA = {
  type: "object",
  properties: {
    scriptLanguage: { type: "string", description: "BCP-47 code of the script's language, e.g. en, es, ta, kn, hi" },
    incidents: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ref: { type: "string" },
          label: { type: "string", description: "Short English label for the incident" },
          locationName: { type: ["string", "null"], description: "Place of occurrence in English/Latin script, or null if not stated" },
          localNames: { type: "array", items: { type: "string" }, description: "Names of the place/entities in the incident country's own language and script" },
          admin: { type: ["string", "null"] },
          country: { type: ["string", "null"] },
          countryCode: { type: ["string", "null"], description: "ISO 3166-1 alpha-2" },
          timezone: { type: ["string", "null"], description: "IANA timezone of the incident location; null if the location is ambiguous" },
          locationAmbiguous: { type: "boolean" },
          ambiguityNote: { type: ["string", "null"] },
          affectedAreas: { type: "array", items: { type: "string" } },
          timeTerm: { type: "string", enum: [...RELATIVE_TERMS] },
          absoluteDate: { type: ["string", "null"], description: "YYYY-MM-DD only if an absolute date is stated" },
          sourceLanguages: { type: "array", items: { type: "string" }, description: "Languages in which original sources about this incident would be published (incident-local first)" },
          sectionId: { type: "string" },
          subsectionId: { type: "string" },
          taxonomyReason: { type: "string" },
          secondary: { type: "array", items: { type: "object", properties: { sectionId: { type: "string" }, subsectionId: { type: "string" }, reason: { type: "string" }, sentenceIndex: { type: "integer" } }, required: ["sectionId", "subsectionId", "reason", "sentenceIndex"] } },
          reach: { type: "string", enum: [...REACH] },
          reachBasis: { type: "string" },
          affectedAreaEvidence: { type: "boolean", description: "true only if the script states the affected area" },
          stage: { type: "string", enum: [...STAGES] },
          stageReason: { type: "string" },
          priority: { type: "string", enum: [...PRIORITIES] },
          priorityReason: { type: ["string", "null"] },
          hasSourcedInstruction: { type: "boolean", description: "true only for an active, attributed instruction such as an evacuation order" },
          incidentQueries: { type: "array", items: { type: "object", properties: { q: { type: "string" }, lang: { type: "string" } }, required: ["q", "lang"] } },
          contextQueries: { type: "array", items: { type: "object", properties: { q: { type: "string" }, lang: { type: "string" }, subject: { type: "string" } }, required: ["q", "lang", "subject"] } },
        },
        required: ["ref", "label", "locationName", "timezone", "locationAmbiguous", "timeTerm", "sourceLanguages", "sectionId", "subsectionId", "taxonomyReason", "reach", "reachBasis", "affectedAreaEvidence", "stage", "stageReason", "priority", "priorityReason", "hasSourcedInstruction", "incidentQueries", "contextQueries"],
      },
    },
    sentences: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          clauses: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string", description: "EXACT substring of the sentence" },
                incidentRef: { type: ["string", "null"] },
                kind: { type: "string", enum: [...CLAIM_KINDS] },
                attribution: { type: ["string", "null"] },
                qualifiers: { type: "array", items: { type: "string", enum: ["so-far", "reportedly", "alleged", "expected", "near", "officials-say", "unconfirmed"] } },
                negated: { type: "boolean" },
                quantities: { type: "array", items: { type: "object", properties: { text: { type: "string" }, value: { type: "string" }, unit: { type: ["string", "null"] } }, required: ["text", "value", "unit"] } },
                entities: { type: "array", items: { type: "object", properties: { text: { type: "string" }, type: { type: "string", enum: ["person", "organisation", "place", "object", "event", "other"] }, localName: { type: ["string", "null"] } }, required: ["text", "type", "localName"] } },
                timeExpressions: { type: "array", items: { type: "object", properties: { text: { type: "string" }, term: { type: "string", enum: [...RELATIVE_TERMS] } }, required: ["text", "term"] } },
              },
              required: ["text", "incidentRef", "kind", "attribution", "qualifiers", "negated", "quantities", "entities", "timeExpressions"],
            },
          },
        },
        required: ["index", "clauses"],
      },
    },
  },
  required: ["scriptLanguage", "incidents", "sentences"],
};

const TAXONOMY_TEXT = TAXONOMY.map((s) => `${s.id} (${s.label}): ${s.subsections.map((x) => x.id).join(", ")}`).join("\n");

const SYSTEM = `You are a newsroom desk editor. Analyse a breaking-news script for a visual-research tool.
${UNTRUSTED_RULES}
Rules:
- Split distinct incidents (different events or similarly named places) into separate incidents. Never merge them.
- Location: give the place of occurrence. If a place name is generic or could be several places (e.g. "Central Station" with no city), set locationAmbiguous=true and timezone=null. Never guess a city.
- timezone must be the IANA zone of the incident location (not the reader's). sourceLanguages: languages of first-party local sources (e.g. Japanese for Japan), not the script language unless they coincide.
- Taxonomy: choose one primary subsection from this list, and add secondary subsections only when a separate sentence reports a distinct fact:
${TAXONOMY_TEXT}
- A later bulletin about roads reopening leads with transport road restrictions even if it mentions the earlier fire.
- Reach is the evidenced affected area, not how widely it is covered. National coverage of a local outage is still local.
- Stage "breaking" needs a newly occurring/announced development in the script. Priority "urgent" needs an active sourced instruction (e.g. evacuation order); dramatic words alone do not qualify.
- Claims: split each sentence into clauses that make separate factual claims. "text" MUST be an exact substring. Mark kind: observed fact, official-statement (attributed to officials), witness, allegation, forecast (warning/prediction), scheduled, inference.
- Keep qualifiers ("so far", "reportedly", "officials say", "near", "expected") attached. negated=true for statements like "no casualties have been reported".
- Entities: include localName in the incident country's language/script where you know it (e.g. Japanese station names in kanji).
- incidentQueries: 2–4 searches for first-party coverage of the actual event, in the incident's local language AND English. contextQueries: 2–4 searches for reusable photos of the exact named place/object (e.g. the station entrance, the market building), in English and local language. Never use reader languages for searching.`;

export interface AnalyzedClause {
  text: string;
  start: number;
  end: number;
  incidentRef: string | null;
  kind: ClaimKind;
  attribution: string | null;
  qualifiers: string[];
  negated: boolean;
  quantities: Quantity[];
  entities: Entity[];
  timeExpressions: Array<{ text: string; term: RelativeTerm }>;
}

export interface AnalyzedIncident {
  ref: string;
  label: string;
  location: { name: string | null; localNames: string[]; admin: string | null; country: string | null; countryCode: string | null; timezone: string | null; ambiguous: boolean; ambiguityNote: string | null };
  affectedAreas: string[];
  timeTerm: RelativeTerm;
  absoluteDate: string | null;
  sourceLanguages: string[];
  primary: { sectionId: string; subsectionId: string; reason: string; coerced: boolean };
  secondary: Array<{ sectionId: string; subsectionId: string; reason: string; sentenceIndex: number }>;
  reach: Reach;
  reachNote: string | null;
  stage: Stage;
  stageReason: string | null;
  priority: Priority;
  priorityReason: string | null;
  incidentQueries: Array<{ q: string; lang: string }>;
  contextQueries: Array<{ q: string; lang: string; subject: string }>;
}

export interface Analysis {
  method: "model" | "heuristic";
  model: string | null;
  modelError: string | null;
  scriptLanguage: string;
  sentences: Array<{ index: number; start: number; end: number; text: string; clauses: AnalyzedClause[] }>;
  incidents: AnalyzedIncident[];
}

const GENERIC_PLACE = /^(?:the\s+)?(?:central|main|city|union|grand|old|new|north|south|east|west)?\s*(?:station|market|hospital|square|bridge|park|airport|bus stand|terminal|mall|stadium)$/i;

/** Gate: a generic place with no city/country is ambiguous; ambiguity removes the timezone. */
export function gateLocation(l: AnalyzedIncident["location"]): AnalyzedIncident["location"] {
  const generic = !!l.name && GENERIC_PLACE.test(l.name.trim()) && !l.admin && !l.country;
  const ambiguous = l.ambiguous || generic || !l.name;
  const tz = !ambiguous && isValidTimeZone(l.timezone) ? l.timezone : null;
  return {
    ...l,
    ambiguous,
    timezone: tz,
    ambiguityNote: ambiguous ? (l.ambiguityNote ?? (generic ? `“${l.name}” is a generic name without a city or country; it could be many places.` : !l.name ? "No place of occurrence is stated." : "Location is ambiguous.")) : null,
  };
}

export function postProcess(raw: ModelOutT, text: string, modelName: string | null, method: "model" | "heuristic" = "model"): Analysis {
  const spans = splitSentences(text);
  const incidents: AnalyzedIncident[] = raw.incidents.map((i) => {
    const primary = coerceTaxonomy(i.sectionId, i.subsectionId);
    const reach = reachFromEvidence({ proposed: i.reach, affectedAreaEvidence: i.affectedAreaEvidence, basis: i.reachBasis });
    const pr = validatePriority(i.priority, i.priorityReason, i.hasSourcedInstruction);
    const location = gateLocation({ name: i.locationName, localNames: i.localNames, admin: i.admin, country: i.country, countryCode: i.countryCode, timezone: i.timezone, ambiguous: i.locationAmbiguous, ambiguityNote: i.ambiguityNote });
    return {
      ref: i.ref,
      label: i.label,
      location,
      affectedAreas: i.affectedAreas,
      timeTerm: i.timeTerm,
      absoluteDate: i.absoluteDate && /^\d{4}-\d{2}-\d{2}$/.test(i.absoluteDate) ? i.absoluteDate : null,
      sourceLanguages: [...new Set(i.sourceLanguages.map((x) => x.toLowerCase()))].slice(0, 3),
      primary: { sectionId: primary.sectionId, subsectionId: primary.subsectionId, reason: primary.coerced ? `${i.taxonomyReason} (model proposal ${i.sectionId}/${i.subsectionId} was not a valid pair; set to ${primary.subsectionId})` : i.taxonomyReason, coerced: primary.coerced },
      secondary: i.secondary
        .map((s) => ({ ...s, ...coerceTaxonomy(s.sectionId, s.subsectionId) }))
        .filter((s) => !s.coerced && s.subsectionId !== primary.subsectionId && s.sentenceIndex >= 0 && s.sentenceIndex < spans.length)
        .map(({ sectionId, subsectionId, reason, sentenceIndex }) => ({ sectionId, subsectionId, reason, sentenceIndex })),
      reach: reach.reach,
      reachNote: reach.note,
      stage: i.stage,
      stageReason: i.stageReason,
      priority: pr.priority,
      priorityReason: pr.note ?? i.priorityReason,
      incidentQueries: i.incidentQueries.filter((q) => q.q.trim()).slice(0, 4),
      contextQueries: i.contextQueries.filter((q) => q.q.trim()).slice(0, 4),
    };
  });
  const refs = new Set(incidents.map((i) => i.ref));
  const sentences = spans.map((sp, index) => {
    const ms = raw.sentences.find((s) => s.index === index);
    const clauses: AnalyzedClause[] = [];
    let from = 0;
    const kept: Array<{ c: ModelOutT["sentences"][number]["clauses"][number]; rel: number }> = [];
    for (const c of ms?.clauses ?? []) {
      const i = sp.text.indexOf(c.text, from);
      if (!c.text.trim() || i < 0) continue;
      from = i + c.text.length;
      const words = c.text.trim().split(/\s+/).filter((w) => /\p{L}|\p{N}/u.test(w)).length;
      const prev = kept[kept.length - 1];
      if (prev && words < 3) {
        // A fragment ("today.") is not a separate claim: fold it into the previous clause.
        const merged = sp.text.slice(prev.rel, i + c.text.length);
        prev.c = { ...prev.c, text: merged, timeExpressions: [...prev.c.timeExpressions, ...c.timeExpressions], qualifiers: [...prev.c.qualifiers, ...c.qualifiers], negated: prev.c.negated || c.negated };
        continue;
      }
      kept.push({ c, rel: i });
    }
    for (const k of kept) clauses.push(clauseFrom(k.c, sp.start + k.rel, k.c.text, refs));
    if (!clauses.length) clauses.push(clauseFrom({ text: sp.text, incidentRef: incidents[0]?.ref ?? null, kind: guessKind(sp.text), attribution: null, qualifiers: [], negated: false, quantities: [], entities: [], timeExpressions: [] }, sp.start, sp.text, refs));
    return { index, start: sp.start, end: sp.end, text: sp.text, clauses };
  });
  return { method, model: modelName, modelError: null, scriptLanguage: raw.scriptLanguage, sentences, incidents };
}

function clauseFrom(c: ModelOutT["sentences"][number]["clauses"][number], start: number, text: string, refs: Set<string>): AnalyzedClause {
  const detQual = detectQualifiers(text);
  const detTime = detectRelativeTerms(text);
  const nums = extractNumbers(text);
  const quantities = [...c.quantities];
  for (const n of nums) if (!quantities.some((q) => q.value === n)) quantities.push({ text: n, value: n, unit: null });
  const timeExpressions = [...c.timeExpressions.filter((t) => text.includes(t.text))];
  for (const t of detTime) if (!timeExpressions.some((x) => x.term === t.term)) timeExpressions.push(t);
  return {
    text,
    start,
    end: start + text.length,
    incidentRef: c.incidentRef && refs.has(c.incidentRef) ? c.incidentRef : [...refs][0] ?? null,
    kind: c.attribution && c.kind === "observed" ? "official-statement" : c.kind,
    attribution: c.attribution ?? (hasAttribution(text) ? "attributed in text" : null),
    qualifiers: [...new Set([...c.qualifiers, ...detQual])],
    negated: c.negated || hasNegation(text),
    quantities,
    entities: c.entities.filter((e) => e.text.trim()),
    timeExpressions,
  };
}

function guessKind(t: string): ClaimKind {
  if (/\b(warn|warning|forecast|expected|likely|alert|will)\b/i.test(t)) return "forecast";
  if (/\b(alleged|allegedly|accused)\b/i.test(t)) return "allegation";
  if (/\b(scheduled|will be held|is due to)\b/i.test(t)) return "scheduled";
  if (hasAttribution(t)) return "official-statement";
  return "observed";
}

// ── Heuristic fallback (no model available) ──────────────────────────────
const KEYWORDS: Array<[RegExp, string]> = [
  [/\b(reopen\w*|re-open\w*|diverted|diversion|road closure|roads? (?:closed|blocked)|traffic)\b/i, "transport-infrastructure.road-restrictions"],
  [/\b(fire|blaze|fire tenders?|firefighters?|fire engines?|burn\w*)\b|火災|火事|आग|ಬೆಂಕಿ|தீ விபத்து|incendio/i, "public-safety.fire-rescue"],
  [/\b(collaps\w+)\b|倒壊/i, "public-safety.structural-collapse"],
  [/\b(crash|collision|accident|derail\w*|explosion)\b|事故/i, "public-safety.accidents"],
  [/\b(missing)\b/i, "public-safety.missing-persons"],
  [/\b(evacuat\w+|relief camp)\b|避難/i, "public-safety.disaster-response"],
  [/\b(convicted|sentenced|verdict|acquitted|judgment)\b/i, "crime-justice.judgments"],
  [/\b(hearing|court|bail|trial)\b/i, "crime-justice.court-proceedings"],
  [/\b(arrested|charged|detained)\b/i, "crime-justice.arrests-charges"],
  [/\b(alleged\w*|investigat\w+)\b/i, "crime-justice.allegations"],
  [/\b(election|polling|votes?|ballot)\b/i, "government-politics.elections"],
  [/\b(trains?|metro|railway|rail|station|line suspended)\b|駅|運転見合わせ|tren|estación/i, "transport-infrastructure.rail-metro"],
  [/\b(flights?|airport|runway)\b/i, "transport-infrastructure.aviation"],
  [/\b(power (?:cut|outage)|blackout|outage|water supply)\b/i, "transport-infrastructure.utilities-outages"],
  [/\b(warning|forecast|alert|orange alert|red alert)\b/i, "weather-environment.forecasts-warnings"],
  [/\b(flood\w*|landslide|earthquake|cyclone|inundat\w+)\b/i, "weather-environment.flooding-hazards"],
  [/\b(outbreak|cases of|infections?)\b/i, "health.outbreaks"],
  [/\b(exam|admissions?)\b/i, "education.exams-admissions"],
  [/\b(match|tournament|wicket|goal)\b/i, "sport.results"],
];

export function heuristicAnalysis(text: string, reason: string | null): Analysis {
  const spans = splitSentences(text);
  const scores = new Map<string, { score: number; sentences: number[] }>();
  spans.forEach((sp, i) => {
    for (const [re, id] of KEYWORDS) {
      if (re.test(sp.text)) {
        // Forecast wording outranks observed-hazard words only in the same sentence.
        const e = scores.get(id) ?? { score: 0, sentences: [] };
        e.score += i === 0 ? 3 : 1;
        e.sentences.push(i);
        scores.set(id, e);
      }
    }
  });
  const ranked = [...scores.entries()].sort((a, b) => b[1].score - a[1].score);
  const primaryId = ranked[0]?.[0] ?? "other.insufficient-evidence";
  const primary = coerceTaxonomy(primaryId.split(".")[0], primaryId);
  const primarySection = primary.sectionId;
  const secondary = ranked
    .slice(1)
    .filter(([id, v]) => id.split(".")[0] !== primarySection && v.sentences.some((s) => !scores.get(primaryId)?.sentences.includes(s) || spans.length === 1))
    .slice(0, 2)
    .map(([id, v]) => ({ sectionId: id.split(".")[0], subsectionId: id, reason: `Separate fact in sentence ${v.sentences[0] + 1}`, sentenceIndex: v.sentences[0] }));
  const placeMatch = /\b(?:in|at|near)\s+((?:[A-Z][\w'’.-]+(?:\s+|,\s*)?){1,5})/u.exec(text);
  const place = placeMatch ? placeMatch[1].replace(/[,\s]+$/, "") : null;
  const raw: ModelOutT = {
    scriptLanguage: /[ऀ-ॿ]/.test(text) ? "hi" : /[ಀ-೿]/.test(text) ? "kn" : /[஀-௿]/.test(text) ? "ta" : /[぀-ヿ一-鿿]/.test(text) ? "ja" : /\b(el|la|los|las|esta|hoy)\b/i.test(text) ? "es" : "en",
    incidents: [
      {
        ref: "I1",
        label: spans[0]?.text.slice(0, 80) ?? "Incident",
        locationName: place,
        localNames: [],
        admin: null,
        country: null,
        countryCode: null,
        timezone: null,
        locationAmbiguous: true,
        ambiguityNote: "Heuristic analysis cannot resolve the location or its timezone; an editor must confirm it.",
        affectedAreas: [],
        timeTerm: detectRelativeTerms(text)[0]?.term ?? "unknown",
        absoluteDate: null,
        sourceLanguages: ["en"],
        sectionId: primary.sectionId,
        subsectionId: primary.subsectionId,
        taxonomyReason: ranked[0] ? `Keyword match in sentence ${scores.get(primaryId)!.sentences[0] + 1} (heuristic)` : "No desk keywords matched (heuristic)",
        secondary,
        reach: "unknown",
        reachBasis: "Heuristic analysis does not establish reach",
        affectedAreaEvidence: false,
        stage: /\b(reopen\w*|resumed|restored|lifted)\b/i.test(text) ? "follow-up" : "unknown",
        stageReason: "Heuristic",
        priority: "undetermined",
        priorityReason: null,
        hasSourcedInstruction: false,
        incidentQueries: place ? [{ q: `${place} ${spans[0]?.text.split(" ").slice(0, 4).join(" ")}`, lang: "en" }] : [],
        contextQueries: place ? [{ q: place, lang: "en", subject: place }] : [],
      },
    ],
    sentences: spans.map((sp, index) => ({
      index,
      clauses: [{ text: sp.text, incidentRef: "I1", kind: guessKind(sp.text), attribution: hasAttribution(sp.text) ? "attributed in text" : null, qualifiers: [], negated: false, quantities: [], entities: place && sp.text.includes(place) ? [{ text: place, type: "place", localName: null }] : [], timeExpressions: [] }],
    })),
  };
  const a = postProcess(raw, text, null, "heuristic");
  a.modelError = reason;
  return a;
}

export async function analyzeScript(text: string, referenceTime: string, declaredLanguage: string | null): Promise<Analysis> {
  const spans = splitSentences(text);
  const user = `Reference time (when the script was filed): ${referenceTime}
Declared script language: ${declaredLanguage ?? "not declared"}
<script>
${spans.map((s, i) => `[${i}] ${s.text}`).join("\n")}
</script>`;
  try {
    const { data, model } = await generateJson({ system: SYSTEM, user, schema: JSON_SCHEMA, validator: ModelOut, maxOutputTokens: 12000, timeoutMs: 120_000 });
    return postProcess(data, text, model);
  } catch (e) {
    return heuristicAnalysis(text, (e as Error).message);
  }
}

export function resolveIncidentTime(inc: AnalyzedIncident, referenceTime: string, leadText?: string) {
  const base = resolveRelative(inc.timeTerm, referenceTime, inc.location.timezone, inc.absoluteDate ? { value: inc.absoluteDate, precision: "day" } : null);
  return leadText ? refineWithClockTime(base, leadText) : base;
}
