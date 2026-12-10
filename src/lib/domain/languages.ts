// Language registry. Data, not an enum: adding a language means adding an
// entry here (or a reader request in the database), never changing logic.
//
// Capabilities are NOT declared here. What actually works per language/script
// (interface strings, machine translation, review, captions, export) is
// measured and stored separately — see capabilities.ts. A language appearing in
// this list is not a claim that it is well supported.

export type Direction = "ltr" | "rtl";

export interface ScriptOption {
  /** ISO 15924 code, e.g. Deva, Arab, Olck */
  script: string;
  /** BCP-47 tag used for lang= attributes and edition keys, e.g. "ks-Arab" */
  tag: string;
  /** Script name written in that script (or English when no native name is common) */
  nativeName: string;
  englishName: string;
  dir: Direction;
  /** CSS font stack key (see fonts.ts) */
  font: string;
}

export interface LanguageEntry {
  /** Stable registry id: ISO 639 code where one exists */
  code: string;
  englishName: string;
  nativeName: string;
  /** Alternate spellings and names, searchable (Latin and native) */
  aliases: string[];
  group: "eighth-schedule" | "additional" | "international";
  scripts: ScriptOption[];
  /** Default script tag */
  defaultTag: string;
}

const s = (script: string, tag: string, nativeName: string, englishName: string, font: string, dir: Direction = "ltr"): ScriptOption => ({
  script,
  tag,
  nativeName,
  englishName,
  dir,
  font,
});

const DEVA = (tag: string) => s("Deva", tag, "देवनागरी", "Devanagari", "deva");
const BENG = (tag: string) => s("Beng", tag, "বাংলা লিপি", "Bengali–Assamese", "beng");
const ARAB = (tag: string) => s("Arab", tag, "نستعلیق", "Perso-Arabic (Nastaliq)", "arab", "rtl");
const LATN = (tag: string) => s("Latn", tag, "Latin", "Latin", "latn");
const KNDA = (tag: string) => s("Knda", tag, "ಕನ್ನಡ ಲಿಪಿ", "Kannada", "knda");
const MLYM = (tag: string) => s("Mlym", tag, "മലയാളം ലിപി", "Malayalam", "mlym");

export const LANGUAGES: LanguageEntry[] = [
  // ── The 22 languages of the Eighth Schedule ──────────────────────────────
  { code: "as", englishName: "Assamese", nativeName: "অসমীয়া", aliases: ["Asamiya", "Axomiya", "Ahomiya"], group: "eighth-schedule", scripts: [BENG("as")], defaultTag: "as" },
  { code: "bn", englishName: "Bengali", nativeName: "বাংলা", aliases: ["Bangla", "Bengalee"], group: "eighth-schedule", scripts: [BENG("bn")], defaultTag: "bn" },
  { code: "brx", englishName: "Bodo", nativeName: "बड़ो", aliases: ["Boro", "Bodo-Kachari", "बोडो"], group: "eighth-schedule", scripts: [DEVA("brx")], defaultTag: "brx" },
  { code: "doi", englishName: "Dogri", nativeName: "डोगरी", aliases: ["Dogari", "Dongri"], group: "eighth-schedule", scripts: [DEVA("doi")], defaultTag: "doi" },
  { code: "gu", englishName: "Gujarati", nativeName: "ગુજરાતી", aliases: ["Gujrati", "Gujerati"], group: "eighth-schedule", scripts: [s("Gujr", "gu", "ગુજરાતી લિપિ", "Gujarati", "gujr")], defaultTag: "gu" },
  { code: "hi", englishName: "Hindi", nativeName: "हिन्दी", aliases: ["Hindī", "हिंदी"], group: "eighth-schedule", scripts: [DEVA("hi")], defaultTag: "hi" },
  { code: "kn", englishName: "Kannada", nativeName: "ಕನ್ನಡ", aliases: ["Kanarese", "Canarese"], group: "eighth-schedule", scripts: [KNDA("kn")], defaultTag: "kn" },
  {
    code: "ks",
    englishName: "Kashmiri",
    nativeName: "کٲشُر",
    aliases: ["Koshur", "Kashur", "कॉशुर", "कश्मीरी"],
    group: "eighth-schedule",
    scripts: [ARAB("ks-Arab"), DEVA("ks-Deva")],
    defaultTag: "ks-Arab",
  },
  {
    code: "gom",
    englishName: "Konkani",
    nativeName: "कोंकणी",
    aliases: ["Konknni", "Goan Konkani", "kok", "ಕೊಂಕಣಿ", "Konkanni"],
    group: "eighth-schedule",
    scripts: [DEVA("gom-Deva"), s("Knda", "gom-Knda", "ಕನ್ನಡ ಲಿಪಿ", "Kannada", "knda"), s("Latn", "gom-Latn", "Romi", "Latin (Romi)", "latn")],
    defaultTag: "gom-Deva",
  },
  { code: "mai", englishName: "Maithili", nativeName: "मैथिली", aliases: ["Maithilee", "Tirhutiya"], group: "eighth-schedule", scripts: [DEVA("mai")], defaultTag: "mai" },
  { code: "ml", englishName: "Malayalam", nativeName: "മലയാളം", aliases: ["Malayalom"], group: "eighth-schedule", scripts: [MLYM("ml")], defaultTag: "ml" },
  {
    code: "mni",
    englishName: "Manipuri (Meitei)",
    nativeName: "ꯃꯤꯇꯩꯂꯣꯟ",
    aliases: ["Meitei", "Meetei", "Meiteilon", "Manipuri", "মৈতৈলোন্"],
    group: "eighth-schedule",
    scripts: [s("Mtei", "mni-Mtei", "ꯃꯤꯇꯩ ꯃꯌꯦꯛ", "Meetei Mayek", "mtei"), BENG("mni-Beng")],
    defaultTag: "mni-Mtei",
  },
  { code: "mr", englishName: "Marathi", nativeName: "मराठी", aliases: ["Marathee"], group: "eighth-schedule", scripts: [DEVA("mr")], defaultTag: "mr" },
  { code: "ne", englishName: "Nepali", nativeName: "नेपाली", aliases: ["Nepalese", "Gorkhali", "Khas kura"], group: "eighth-schedule", scripts: [DEVA("ne")], defaultTag: "ne" },
  { code: "or", englishName: "Odia", nativeName: "ଓଡ଼ିଆ", aliases: ["Oriya", "Odiya"], group: "eighth-schedule", scripts: [s("Orya", "or", "ଓଡ଼ିଆ ଲିପି", "Odia", "orya")], defaultTag: "or" },
  {
    code: "pa",
    englishName: "Punjabi",
    nativeName: "ਪੰਜਾਬੀ",
    aliases: ["Panjabi", "پنجابی", "Gurmukhi", "Shahmukhi"],
    group: "eighth-schedule",
    scripts: [s("Guru", "pa-Guru", "ਗੁਰਮੁਖੀ", "Gurmukhi", "guru"), ARAB("pa-Arab")],
    defaultTag: "pa-Guru",
  },
  { code: "sa", englishName: "Sanskrit", nativeName: "संस्कृतम्", aliases: ["Samskrita", "Samskritam", "संस्कृत"], group: "eighth-schedule", scripts: [DEVA("sa")], defaultTag: "sa" },
  {
    code: "sat",
    englishName: "Santali",
    nativeName: "ᱥᱟᱱᱛᱟᱲᱤ",
    aliases: ["Santhali", "Santal", "संताली", "সাঁওতালি"],
    group: "eighth-schedule",
    scripts: [s("Olck", "sat-Olck", "ᱚᱞ ᱪᱤᱠᱤ", "Ol Chiki", "olck"), DEVA("sat-Deva"), BENG("sat-Beng"), s("Orya", "sat-Orya", "ଓଡ଼ିଆ ଲିପି", "Odia", "orya"), LATN("sat-Latn")],
    defaultTag: "sat-Olck",
  },
  {
    code: "sd",
    englishName: "Sindhi",
    nativeName: "سنڌي",
    aliases: ["Sindhee", "सिन्धी"],
    group: "eighth-schedule",
    scripts: [s("Arab", "sd-Arab", "عربي سنڌي", "Perso-Arabic (Naskh)", "arabNaskh", "rtl"), DEVA("sd-Deva")],
    defaultTag: "sd-Arab",
  },
  { code: "ta", englishName: "Tamil", nativeName: "தமிழ்", aliases: ["Tamizh", "Thamizh"], group: "eighth-schedule", scripts: [s("Taml", "ta", "தமிழ் எழுத்து", "Tamil", "taml")], defaultTag: "ta" },
  { code: "te", englishName: "Telugu", nativeName: "తెలుగు", aliases: ["Telegu", "Tenugu"], group: "eighth-schedule", scripts: [s("Telu", "te", "తెలుగు లిపి", "Telugu", "telu")], defaultTag: "te" },
  { code: "ur", englishName: "Urdu", nativeName: "اردو", aliases: ["Urdū", "उर्दू", "Hindustani (Urdu)"], group: "eighth-schedule", scripts: [ARAB("ur")], defaultTag: "ur" },

  // ── Additional languages (beyond the Schedule) ───────────────────────────
  { code: "bho", englishName: "Bhojpuri", nativeName: "भोजपुरी", aliases: ["Bhojapuri", "Purbi"], group: "additional", scripts: [DEVA("bho")], defaultTag: "bho" },
  { code: "tcy", englishName: "Tulu", nativeName: "ತುಳು", aliases: ["Tullu", "Tulu bhashe", "തുളു"], group: "additional", scripts: [KNDA("tcy-Knda"), MLYM("tcy-Mlym")], defaultTag: "tcy-Knda" },
  { code: "kha", englishName: "Khasi", nativeName: "Ka Ktien Khasi", aliases: ["Khasia", "Khashi"], group: "additional", scripts: [LATN("kha")], defaultTag: "kha" },
  { code: "grt", englishName: "Garo", nativeName: "A·chikku", aliases: ["Achik", "A'chik", "Mande"], group: "additional", scripts: [LATN("grt")], defaultTag: "grt" },
  { code: "lus", englishName: "Mizo", nativeName: "Mizo ṭawng", aliases: ["Lushai", "Duhlian"], group: "additional", scripts: [LATN("lus")], defaultTag: "lus" },
  { code: "trp", englishName: "Kokborok", nativeName: "Kokborok", aliases: ["Tripuri", "Tiprakok"], group: "additional", scripts: [LATN("trp-Latn"), BENG("trp-Beng")], defaultTag: "trp-Latn" },
  { code: "awa", englishName: "Awadhi", nativeName: "अवधी", aliases: ["Abadhi", "Baiswari"], group: "additional", scripts: [DEVA("awa")], defaultTag: "awa" },
  { code: "mag", englishName: "Magahi", nativeName: "मगही", aliases: ["Magadhi"], group: "additional", scripts: [DEVA("mag")], defaultTag: "mag" },
  { code: "hne", englishName: "Chhattisgarhi", nativeName: "छत्तीसगढ़ी", aliases: ["Chattisgarhi", "Khaltahi"], group: "additional", scripts: [DEVA("hne")], defaultTag: "hne" },
  { code: "raj", englishName: "Rajasthani", nativeName: "राजस्थानी", aliases: ["Marwari", "मारवाड़ी"], group: "additional", scripts: [DEVA("raj")], defaultTag: "raj" },
  { code: "bgc", englishName: "Haryanvi", nativeName: "हरियाणवी", aliases: ["Bangru", "Jatu"], group: "additional", scripts: [DEVA("bgc")], defaultTag: "bgc" },
  { code: "bhb", englishName: "Bhili", nativeName: "भीली", aliases: ["Bhilodi", "Bhil"], group: "additional", scripts: [DEVA("bhb")], defaultTag: "bhb" },
  { code: "gon", englishName: "Gondi", nativeName: "गोंडी", aliases: ["Koitur", "Gond"], group: "additional", scripts: [DEVA("gon-Deva"), s("Telu", "gon-Telu", "తెలుగు లిపి", "Telugu", "telu")], defaultTag: "gon-Deva" },
  { code: "kru", englishName: "Kurukh", nativeName: "कुँड़ुख़", aliases: ["Oraon", "Kurux"], group: "additional", scripts: [DEVA("kru")], defaultTag: "kru" },
  { code: "unr", englishName: "Mundari", nativeName: "मुंडारी", aliases: ["Munda", "Horo"], group: "additional", scripts: [DEVA("unr")], defaultTag: "unr" },
  { code: "lep", englishName: "Lepcha", nativeName: "Róng ríng", aliases: ["Rong", "Róngkup"], group: "additional", scripts: [LATN("lep-Latn")], defaultTag: "lep-Latn" },
  { code: "kfa", englishName: "Kodava", nativeName: "ಕೊಡವ ತಕ್ಕ್", aliases: ["Coorgi", "Kodava takk"], group: "additional", scripts: [KNDA("kfa")], defaultTag: "kfa" },

  // ── Optional international option ─────────────────────────────────────────
  { code: "en", englishName: "English", nativeName: "English", aliases: ["Angrezi", "अंग्रेज़ी"], group: "international", scripts: [LATN("en")], defaultTag: "en" },
];

export const EIGHTH_SCHEDULE_CODES = LANGUAGES.filter((l) => l.group === "eighth-schedule").map((l) => l.code);

const byCode = new Map(LANGUAGES.map((l) => [l.code, l]));
const byTag = new Map<string, { language: LanguageEntry; script: ScriptOption }>();
for (const l of LANGUAGES) for (const sc of l.scripts) byTag.set(sc.tag.toLowerCase(), { language: l, script: sc });

export function getLanguage(code: string): LanguageEntry | undefined {
  return byCode.get(code);
}

/** Resolve a BCP-47 edition tag ("ur", "ks-Arab", "pa-Guru") or a bare language code. */
export function resolveTag(tag: string | null | undefined): { language: LanguageEntry; script: ScriptOption } | undefined {
  if (!tag) return undefined;
  const hit = byTag.get(tag.toLowerCase());
  if (hit) return hit;
  const lang = byCode.get(tag.split("-")[0].toLowerCase());
  if (!lang) return undefined;
  const script = lang.scripts.find((x) => x.tag === lang.defaultTag) ?? lang.scripts[0];
  return { language: lang, script };
}

export function isKnownTag(tag: string): boolean {
  return byTag.has(tag.toLowerCase());
}

function fold(x: string): string {
  return x
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Search by English name, native name, alias, code or script tag. Ranked: exact > prefix > contains. */
export function searchLanguages(query: string, list: LanguageEntry[] = LANGUAGES): LanguageEntry[] {
  const q = fold(query);
  if (!q) return list;
  const scored: Array<{ l: LanguageEntry; score: number }> = [];
  for (const l of list) {
    const names = [l.englishName, l.nativeName, l.code, ...l.aliases, ...l.scripts.map((x) => x.tag), ...l.scripts.map((x) => x.englishName)].map(fold);
    let score = 0;
    for (const n of names) {
      if (n === q) score = Math.max(score, 3);
      else if (n.startsWith(q)) score = Math.max(score, 2);
      else if (n.includes(q)) score = Math.max(score, 1);
    }
    if (score) scored.push({ l, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.l.englishName.localeCompare(b.l.englishName)).map((x) => x.l);
}

/** Source-language names used for search planning (incident-local languages, not reader languages). */
export const SOURCE_LANGUAGE_NAMES: Record<string, string> = {
  ja: "Japanese",
  zh: "Chinese",
  ko: "Korean",
  es: "Spanish",
  fr: "French",
  de: "German",
  pt: "Portuguese",
  it: "Italian",
  ru: "Russian",
  ar: "Arabic",
  tr: "Turkish",
  id: "Indonesian",
  th: "Thai",
  vi: "Vietnamese",
  nl: "Dutch",
  pl: "Polish",
  uk: "Ukrainian",
  he: "Hebrew",
  fa: "Persian",
  sw: "Swahili",
  en: "English",
  ...Object.fromEntries(LANGUAGES.map((l) => [l.code, l.englishName])),
};

export function languageLabel(code: string | null | undefined): string {
  if (!code) return "unknown";
  const r = resolveTag(code);
  if (r) return `${r.language.englishName}${r.language.scripts.length > 1 ? ` (${r.script.englishName})` : ""}`;
  return SOURCE_LANGUAGE_NAMES[code.split("-")[0]] ?? code;
}
