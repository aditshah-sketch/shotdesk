// Edition accuracy checks. Every translated item is linked to a claim ID and
// claim version. Automated checks can only move an item to "awaiting review";
// they never certify it. Only a recorded fluent human reviewer can mark an
// edition "reviewed". Round-trip translation is a signal, not a certificate.

import { extractNumbers, hasNegation, QUALIFIER_PATTERNS } from "./text";

export type EditionStatus = "machine-draft" | "awaiting-review" | "reviewed" | "human-authored" | "unavailable" | "stale";

export interface CheckResult {
  id: "numbers" | "names" | "negation" | "qualifiers" | "attribution" | "kind" | "quotation" | "time" | "units" | "back-translation";
  ok: boolean | null; // null = could not be checked automatically for this language
  detail: string;
}

export interface SourceFacts {
  text: string;
  numbers: string[];
  names: string[];
  negated: boolean;
  qualifiers: string[];
  attribution: string | null;
  kind: string;
  units: string[];
  timeWords: string[];
}

export interface TranslationSelfReport {
  /** Names as rendered in the translation (model-reported mapping original → rendered) */
  names?: Array<{ original: string; rendered: string }>;
  /** Exact substring of the translation that carries the negation, if any */
  negationMarker?: string | null;
  /** Exact substrings carrying "so far" / "reportedly" / "expected" etc. */
  qualifierMarkers?: Array<{ id: string; marker: string }>;
  attributionMarker?: string | null;
  /** Independent back-translation into English (from a separate call where available) */
  backTranslation?: string | null;
}

const NEGATION_EN = /\b(no|not|none|never|without|nobody|zero)\b|n't\b/i;

/**
 * Check a translated text against the source facts. `lang` is the edition's
 * language code (used only for messages); checks are lexical and conservative.
 */
export function checkTranslation(src: SourceFacts, translated: string, report: TranslationSelfReport = {}): CheckResult[] {
  const out: CheckResult[] = [];

  // Numbers: every source number must appear (any digit system).
  const tNums = new Set(extractNumbers(translated));
  const missingNums = src.numbers.filter((n) => !tNums.has(n));
  const extraNums = [...tNums].filter((n) => !src.numbers.includes(n));
  out.push({
    id: "numbers",
    ok: missingNums.length === 0 && extraNums.length === 0,
    detail: missingNums.length || extraNums.length ? `Missing: ${missingNums.join(", ") || "—"}; unexpected: ${extraNums.join(", ") || "—"}` : src.numbers.length ? `All numbers preserved (${src.numbers.join(", ")})` : "No numbers in source",
  });

  // Names: each source name must be present as reported, and the reported rendering must occur in the text.
  if (src.names.length) {
    const mapped = new Map((report.names ?? []).map((n) => [n.original, n.rendered]));
    const problems: string[] = [];
    for (const n of src.names) {
      const r = mapped.get(n);
      if (translated.includes(n)) continue; // kept in original script
      if (!r) problems.push(`${n}: no rendering reported`);
      else if (!translated.includes(r)) problems.push(`${n} → “${r}” not found in text`);
    }
    out.push({ id: "names", ok: problems.length === 0, detail: problems.length ? problems.join("; ") : `Names preserved: ${src.names.join(", ")}` });
  }

  // Negation: source negated ⇒ a negation marker must be present, and it must actually occur in the text.
  if (src.negated) {
    const marker = report.negationMarker ?? null;
    const lexical = hasNegation(translated);
    const ok = (!!marker && translated.includes(marker)) || lexical;
    const backOk = report.backTranslation ? NEGATION_EN.test(report.backTranslation) : null;
    out.push({
      id: "negation",
      ok: ok && backOk !== false,
      detail: !ok ? "Source is negated (e.g. “no … reported”) but no negation was found in the translation." : backOk === false ? "Back-translation lost the negation." : `Negation present (“${marker ?? "lexical match"}”).`,
    });
  } else if (hasNegation(translated) && !report.negationMarker) {
    out.push({ id: "negation", ok: null, detail: "Translation contains a possible negation the source does not have — check wording." });
  }

  // Qualifiers: "so far", "reportedly", "expected", "officials say"…
  for (const q of src.qualifiers) {
    const reported = report.qualifierMarkers?.find((m) => m.id === q);
    const pattern = QUALIFIER_PATTERNS.find((p) => p.id === q)?.re;
    const lexical = pattern ? pattern.test(translated) : false;
    const present = (!!reported && translated.includes(reported.marker)) || lexical;
    const back = report.backTranslation && pattern ? pattern.test(report.backTranslation) : null;
    out.push({
      id: "qualifiers",
      ok: present && back !== false ? true : present ? null : false,
      detail: present ? `Qualifier “${q}” kept${reported ? ` as “${reported.marker}”` : ""}${back === false ? " (back-translation dropped it — needs review)" : ""}.` : `Qualifier “${q}” missing: the translation may state as final what the source says is provisional.`,
    });
  }

  if (src.attribution) {
    const m = report.attributionMarker;
    out.push({ id: "attribution", ok: !!m && translated.includes(m), detail: m && translated.includes(m) ? `Attribution kept (“${m}”).` : `Attribution to “${src.attribution}” not found — a statement must not become an established fact.` });
  }
  return out;
}

export function checksPass(results: CheckResult[]): boolean {
  return results.every((r) => r.ok !== false);
}

/** Status after automated checks. Never "reviewed": that requires a recorded human reviewer. */
export function statusAfterChecks(results: CheckResult[]): EditionStatus {
  return checksPass(results) ? "awaiting-review" : "machine-draft";
}
