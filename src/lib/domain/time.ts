// Time handling. Rules:
//  - Relative expressions ("this morning") resolve against the story's
//    reference instant in the INCIDENT's timezone — never the reader's device.
//  - Precision is preserved: a date-only source never becomes a precise time.
//  - Capture, publication, repost, event and retrieval times are separate fields.

export type TimePrecision = "minute" | "hour" | "part-of-day" | "day" | "month" | "year" | "unknown";

export interface TimeValue {
  /** Local date or date-time in `tz` (YYYY-MM-DD, or YYYY-MM-DDTHH:mm). null = unknown. */
  value: string | null;
  precision: TimePrecision;
  /** IANA timezone the value is expressed in; null when unknown */
  tz: string | null;
  /** Part of day when precision is "part-of-day" */
  partOfDay?: "morning" | "afternoon" | "evening" | "night" | null;
  /** Human-readable basis: where this value came from */
  basis: string;
  evidenceIds: string[];
}

export const UNKNOWN_TIME = (basis = "No evidence"): TimeValue => ({ value: null, precision: "unknown", tz: null, basis, evidenceIds: [] });

export const RELATIVE_TERMS = [
  "today",
  "this-morning",
  "this-afternoon",
  "this-evening",
  "tonight",
  "last-night",
  "yesterday",
  "tomorrow",
  "earlier-today",
  "absolute",
  "unknown",
] as const;
export type RelativeTerm = (typeof RELATIVE_TERMS)[number];

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Local calendar parts of an instant in a timezone. */
export function localParts(instantIso: string, tz: string): { date: string; time: string; hour: number } {
  const d = new Date(instantIso);
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, hour: Number(p.hour) };
}

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/**
 * Resolve a relative term against a reference instant, in the incident timezone.
 * Returns an unresolved value (not a guess) when the timezone is unknown.
 */
export function resolveRelative(term: RelativeTerm, referenceInstant: string, tz: string | null, absolute?: { value: string; precision: TimePrecision } | null): TimeValue {
  if (term === "absolute" && absolute?.value) {
    return { value: absolute.value, precision: absolute.precision, tz: isValidTimeZone(tz) ? tz : null, basis: "Absolute date stated in the script", evidenceIds: [] };
  }
  if (term === "unknown" || term === "absolute") return UNKNOWN_TIME("No time expression could be resolved");
  if (!isValidTimeZone(tz)) {
    return { ...UNKNOWN_TIME(`“${term}” cannot be resolved: the incident location/timezone is not established`), precision: "unknown" };
  }
  const { date } = localParts(referenceInstant, tz);
  const basis = (d: string) => `“${term.replace(/-/g, " ")}” resolved against the story reference time ${referenceInstant} in ${tz} → ${d}`;
  switch (term) {
    case "today":
    case "earlier-today":
      return { value: date, precision: "day", tz, basis: basis(date), evidenceIds: [] };
    case "this-morning":
      return { value: date, precision: "part-of-day", partOfDay: "morning", tz, basis: basis(`${date} morning`), evidenceIds: [] };
    case "this-afternoon":
      return { value: date, precision: "part-of-day", partOfDay: "afternoon", tz, basis: basis(`${date} afternoon`), evidenceIds: [] };
    case "this-evening":
      return { value: date, precision: "part-of-day", partOfDay: "evening", tz, basis: basis(`${date} evening`), evidenceIds: [] };
    case "tonight":
      return { value: date, precision: "part-of-day", partOfDay: "night", tz, basis: basis(`${date} night`), evidenceIds: [] };
    case "last-night": {
      const y = addDays(date, -1);
      return { value: y, precision: "part-of-day", partOfDay: "night", tz, basis: basis(`${y} night`), evidenceIds: [] };
    }
    case "yesterday": {
      const y = addDays(date, -1);
      return { value: y, precision: "day", tz, basis: basis(y), evidenceIds: [] };
    }
    case "tomorrow": {
      const t = addDays(date, 1);
      return { value: t, precision: "day", tz, basis: basis(t), evidenceIds: [] };
    }
  }
}

/** Deterministic detection of common English relative-time phrases (fallback and cross-check for the model). */
export function detectRelativeTerms(text: string): Array<{ text: string; term: RelativeTerm }> {
  const rules: Array<[RegExp, RelativeTerm]> = [
    [/\bthis morning\b/i, "this-morning"],
    [/\bthis afternoon\b/i, "this-afternoon"],
    [/\bthis evening\b/i, "this-evening"],
    [/\btonight\b/i, "tonight"],
    [/\blast night\b/i, "last-night"],
    [/\bearlier today\b/i, "earlier-today"],
    [/\btoday\b/i, "today"],
    [/\byesterday\b/i, "yesterday"],
    [/\btomorrow\b/i, "tomorrow"],
    // A few non-English markers used in tests and common scripts
    [/今朝/, "this-morning"],
    [/今日|本日/, "today"],
    [/esta mañana/i, "this-morning"],
    [/\bhoy\b/i, "today"],
    [/आज सुबह/, "this-morning"],
    [/ಇಂದು ಬೆಳಿಗ್ಗೆ/, "this-morning"],
    [/இன்று காலை/, "this-morning"],
  ];
  const out: Array<{ text: string; term: RelativeTerm }> = [];
  const seen = new Set<RelativeTerm>();
  for (const [re, term] of rules) {
    const m = re.exec(text);
    if (m && !seen.has(term)) {
      // "this morning" also contains no "today"; avoid double-counting "today" inside "earlier today"
      if (term === "today" && (seen.has("earlier-today") || seen.has("this-morning"))) continue;
      out.push({ text: m[0], term });
      seen.add(term);
    }
  }
  return out;
}

/** Parse an ISO-like timestamp with its precision preserved. Date-only stays date-only. */
export function parseSourceTime(raw: string | null | undefined, basis: string, tzHint: string | null = null): TimeValue {
  if (!raw) return UNKNOWN_TIME(basis + ": not provided");
  const v = raw.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) return { value: v, precision: "day", tz: tzHint, basis, evidenceIds: [] };
  m = /^(\d{4}):(\d{2}):(\d{2})$/.exec(v); // EXIF date-only
  if (m) return { value: `${m[1]}-${m[2]}-${m[3]}`, precision: "day", tz: tzHint, basis, evidenceIds: [] };
  m = /^(\d{4})[-:](\d{2})[-:](\d{2})[ T](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(v);
  if (m) {
    const local = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
    if (m[6]) {
      // Absolute instant: keep in UTC unless a tz hint is supplied.
      const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00${m[6] === "Z" ? "Z" : m[6].length === 5 ? m[6].slice(0, 3) + ":" + m[6].slice(3) : m[6]}`;
      if (tzHint && isValidTimeZone(tzHint)) {
        const p = localParts(iso, tzHint);
        return { value: `${p.date}T${p.time}`, precision: "minute", tz: tzHint, basis, evidenceIds: [] };
      }
      const u = new Date(iso).toISOString();
      return { value: `${u.slice(0, 10)}T${u.slice(11, 16)}`, precision: "minute", tz: "UTC", basis, evidenceIds: [] };
    }
    // Wall-clock without offset (e.g. EXIF): timezone genuinely unknown unless hinted.
    return { value: local, precision: "minute", tz: tzHint, basis: tzHint ? basis : `${basis} (camera clock, timezone not recorded)`, evidenceIds: [] };
  }
  m = /^(\d{4})-(\d{2})$/.exec(v);
  if (m) return { value: v, precision: "month", tz: tzHint, basis, evidenceIds: [] };
  m = /^(\d{4})$/.exec(v);
  if (m) return { value: v, precision: "year", tz: tzHint, basis, evidenceIds: [] };
  const t = Date.parse(v);
  if (!Number.isNaN(t)) {
    const u = new Date(t).toISOString();
    return { value: `${u.slice(0, 10)}T${u.slice(11, 16)}`, precision: "minute", tz: "UTC", basis, evidenceIds: [] };
  }
  return UNKNOWN_TIME(`${basis}: unparseable “${v.slice(0, 40)}”`);
}

/** The calendar date (YYYY-MM-DD) of a time value, or null. */
export function dateOf(t: TimeValue | null | undefined): string | null {
  if (!t?.value) return null;
  if (t.precision === "month" || t.precision === "year") return null;
  return t.value.slice(0, 10);
}

/** Convert a time value to the calendar date in another timezone where that is meaningful. */
export function dateIn(t: TimeValue | null | undefined, tz: string | null): string | null {
  if (!t?.value || !tz) return dateOf(t);
  if ((t.precision === "minute" || t.precision === "hour") && t.tz && isValidTimeZone(t.tz) && isValidTimeZone(tz)) {
    // Interpret the wall-clock value in its own tz, then project.
    const iso = wallClockToInstant(t.value, t.tz);
    if (iso) return localParts(iso, tz).date;
  }
  return dateOf(t);
}

/** Approximate inverse of localParts: wall clock in tz → UTC instant. */
export function wallClockToInstant(local: string, tz: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Compute the tz offset at the guess, then correct once (sufficient outside DST edges).
  const p = localParts(new Date(guess).toISOString(), tz);
  const asUtc = Date.parse(`${p.date}T${p.time}:00Z`);
  const offset = asUtc - guess;
  return new Date(guess - offset).toISOString();
}

/**
 * Compare a source time against an incident date. "before" means the source
 * provably predates the incident date (e.g. an image published years earlier).
 */
export function relationToIncidentDate(src: TimeValue | null | undefined, incidentDate: string | null, incidentTz: string | null): "before" | "same-day" | "after" | "unknown" {
  if (!incidentDate || !src?.value) return "unknown";
  if (src.precision === "year") return src.value < incidentDate.slice(0, 4) ? "before" : "unknown";
  if (src.precision === "month") return src.value < incidentDate.slice(0, 7) ? "before" : "unknown";
  const d = dateIn(src, incidentTz);
  if (!d) return "unknown";
  if (d < incidentDate) return "before";
  if (d === incidentDate) return "same-day";
  return "after";
}

export function describeTime(t: TimeValue | null | undefined): string {
  if (!t || !t.value) return "unknown";
  const tz = t.tz ? ` (${t.tz})` : " (timezone unknown)";
  if (t.precision === "part-of-day") return `${t.value} ${t.partOfDay ?? ""}${tz}`.replace(/\s+/g, " ");
  if (t.precision === "minute") return `${t.value.replace("T", " ")}${tz}`;
  if (t.precision === "hour") return `about ${t.value.replace("T", " ")}${tz}`;
  return `${t.value}${t.precision === "day" ? "" : ` (${t.precision} precision)`}${t.tz ? tz : ""}`;
}

/**
 * Sharpen a day / part-of-day event time with a clock time stated in the
 * lead sentence ("shortly before 1 p.m.", "at 12:50", "13:05"). The clock
 * time is read as local time at the incident. Approximate wording keeps
 * hour precision; an exact time keeps minute precision.
 */
export function refineWithClockTime(t: TimeValue, lead: string): TimeValue {
  if (!t.value || !t.tz || !["day", "part-of-day"].includes(t.precision)) return t;
  const m = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=\W|$)|\b([01]?\d|2[0-3]):([0-5]\d)\b/i.exec(lead);
  if (!m) return t;
  let h: number;
  let min: number | null;
  if (m[3]) {
    h = +m[1] % 12 + (/p/i.test(m[3]) ? 12 : 0);
    min = m[2] ? +m[2] : null;
  } else {
    h = +m[4];
    min = +m[5];
  }
  if (h > 23 || (min != null && min > 59)) return t;
  const approx = /\b(shortly|about|around|approximately|roughly|nearly|before|after|just)\b[^.]{0,12}$/i.test(lead.slice(0, m.index));
  const hh = String(h).padStart(2, "0");
  const mm = String(min ?? 0).padStart(2, "0");
  const exact = min != null && !approx;
  return {
    ...t,
    value: `${t.value.slice(0, 10)}T${hh}:${mm}`,
    precision: exact ? "minute" : "hour",
    partOfDay: null,
    basis: `${t.basis}; clock time “${m[0].trim()}”${approx ? " (approximate)" : ""} in the lead sentence, read as local time in ${t.tz}`,
  };
}

/**
 * Captions that say the picture is older than the story ("file photo",
 * "representative image", an earlier year). Newsrooms label reused pictures
 * this way very consistently, so it is a cheap first check before any date
 * evidence. Applies to incident use only: a labelled archive picture is fine
 * as context.
 */
const OLD_PICTURE = [
  /\bfile (?:photo|picture|pic|image)\b/i,
  /\(file\)/i,
  /\brepresentative (?:image|photo|picture|pic)\b/i,
  /\b(?:image|photo|picture) (?:used )?for representation(?:al)? purposes?\b/i,
  /\brepresentational (?:image|photo|picture)\b/i,
  /\barchive (?:photo|picture|image|footage)\b/i,
  /\bstock (?:photo|image|picture)\b/i,
  /\bimage (?:is )?for illustrat(?:ion|ive) (?:purposes? )?only\b/i,
  /फ़?ाइल (?:फोटो|फ़ोटो|तस्वीर)|प्रतीकात्मक (?:फोटो|तस्वीर|चित्र)|सांकेतिक (?:फोटो|तस्वीर)/,
  /கோப்புப் ?படம்/,
  /ফাইল (?:ছবি|ফটো)|প্রতীকী ছবি/,
  /ఫైల్ ఫోటో|ప్రతీకాత్మక చిత్రం/,
  /ಸಾಂದರ್ಭಿಕ ಚಿತ್ರ|ಕಡತ ಚಿತ್ರ/,
  /ഫയൽ (?:ചിത്രം|ഫോട്ടോ)|പ്രതീകാത്മക ചിത്രം/,
  /फाइल फोटो|प्रातिनिधिक (?:छायाचित्र|फोटो)/,
  /فائل فوٹو|علامتی تصویر/,
  /ફાઇલ (?:ફોટો|તસવીર)|પ્રતીકાત્મક તસવીર/,
  /ਫਾਈਲ ਫੋਟੋ/,
];

export function detectOldPictureWording(
  incidentDate: string | null,
  caption: string | null | undefined,
  ...otherText: Array<string | null | undefined>
): string | null {
  const hay = [caption, ...otherText].filter(Boolean).join(" ‖ ");
  for (const re of OLD_PICTURE) {
    const m = re.exec(hay);
    if (m) return `Caption or title says “${m[0]}”`;
  }
  // An earlier year in the caption itself (not the headline, which may recall history).
  const year = incidentDate ? Number(incidentDate.slice(0, 4)) : NaN;
  if (caption && Number.isFinite(year)) {
    for (const m of caption.matchAll(/\b(19[5-9]\d|20\d\d)\b/g)) {
      const y = Number(m[1]);
      if (y < year) return `Caption mentions ${y}, earlier than the incident year ${year}`;
    }
  }
  return null;
}
