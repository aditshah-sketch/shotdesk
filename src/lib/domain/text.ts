// Script text utilities: exact-span sentence splitting, qualifier / negation /
// attribution / quantity detection, digit normalisation across Indian and
// other scripts. All functions are deterministic and work on the original text.

export interface Span {
  start: number;
  end: number;
  text: string;
}

const SENTENCE_END = /[.!?。！？।॥۔]+["'”’»)\]]*(?=\s+|$)|[。！？]/gu;

/** Split into sentences, keeping exact character spans into the original. */
export function splitSentences(text: string): Span[] {
  const out: Span[] = [];
  let start = 0;
  // skip leading whitespace
  const pushSpan = (s: number, e: number) => {
    let a = s;
    let b = e;
    while (a < b && /\s/u.test(text[a])) a++;
    while (b > a && /\s/u.test(text[b - 1])) b--;
    if (b > a) out.push({ start: a, end: b, text: text.slice(a, b) });
  };
  SENTENCE_END.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SENTENCE_END.exec(text))) {
    const end = m.index + m[0].length;
    // Don't split on common abbreviations and decimals
    const before = text.slice(Math.max(0, m.index - 6), m.index + 1);
    if (/\b(?:Mr|Mrs|Ms|Dr|St|No|vs|Jr|Sr|Lt|Col|Gen|Rs|approx)\.$/i.test(before) || /\d\.\d/.test(text.slice(m.index - 1, m.index + 2))) continue;
    // a.m. / p.m. / e.g. / U.S.: an abbreviation followed by a lowercase word continues the sentence
    const next = text.slice(end).match(/^\s*(\S)/)?.[1] ?? "";
    if (/(?:\b[ap]\.m|\be\.g|\bi\.e|\b[A-Z]\.[A-Z])\.$/.test(before) && (/\p{Ll}/u.test(next) || /\d/.test(next))) continue;
    pushSpan(start, end);
    start = end;
  }
  pushSpan(start, text.length);
  // Paragraph breaks also end sentences
  return out.flatMap((sp) => {
    const parts = sp.text.split(/\n\s*\n/);
    if (parts.length === 1) return [sp];
    const res: Span[] = [];
    let off = sp.start;
    for (const p of parts) {
      const idx = text.indexOf(p, off);
      if (p.trim()) {
        const lead = p.length - p.trimStart().length;
        res.push({ start: idx + lead, end: idx + lead + p.trim().length, text: p.trim() });
      }
      off = idx + p.length;
    }
    return res;
  });
}

/** Locate `needle` inside `haystack` starting at `from`; returns null if not an exact substring. */
export function findSpan(haystack: string, needle: string, from = 0): Span | null {
  if (!needle) return null;
  const i = haystack.indexOf(needle, from);
  if (i < 0) return null;
  return { start: i, end: i + needle.length, text: needle };
}

// ── Digits ────────────────────────────────────────────────────────────────
const DIGIT_BLOCKS = [
  0x0660, // Arabic-Indic
  0x06f0, // Extended Arabic-Indic (Urdu, Persian, Sindhi variants)
  0x0966, // Devanagari
  0x09e6, // Bengali
  0x0a66, // Gurmukhi
  0x0ae6, // Gujarati
  0x0b66, // Odia
  0x0be6, // Tamil
  0x0c66, // Telugu
  0x0ce6, // Kannada
  0x0d66, // Malayalam
  0x1c50, // Ol Chiki
  0xabf0, // Meetei Mayek
  0xff10, // Fullwidth
];

export function normalizeDigits(s: string): string {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    const block = DIGIT_BLOCKS.find((b) => cp >= b && cp <= b + 9);
    out += block !== undefined ? String(cp - block) : ch;
  }
  return out;
}

const WORD_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, hundred: 100, dozen: 12,
};

/** Extract numeric values (as normalised strings), including English number words. */
export function extractNumbers(s: string): string[] {
  const norm = normalizeDigits(s);
  // Thousands separators vary (40,000 · 40.000 · 1,00,000): strip group separators, keep decimals.
  const nums = (norm.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,(?=\d{2,3}(?:[.,]|$))/g, "").replace(/\.(?=\d{3}$)/g, "").replace(/^(\d+)[.,]0+$/, "$1"));
  for (const w of norm.toLowerCase().match(/\b[a-z]+\b/g) ?? []) if (w in WORD_NUMBERS) nums.push(String(WORD_NUMBERS[w]));
  return nums;
}

// ── Qualifiers, negation and attribution ──────────────────────────────────
// English patterns are complete enough for tests and fallback analysis; for
// other languages the model proposes markers and these lists cross-check the
// most consequential ones.

export const QUALIFIER_PATTERNS: Array<{ id: string; re: RegExp }> = [
  { id: "so-far", re: /\bso far\b|\bas of now\b|\byet\b|अब तक|अभी तक|ابھی تک|ಇದುವರೆಗೆ|ಈವರೆಗೆ|இதுவரை|اب تک|এখনও পর্যন্ত|এ পর্যন্ত|ఇప్పటివరకు|ഇതുവരെ|आतापर्यंत|અત્યાર સુધી|ਹੁਣ ਤੱਕ|ଏଯାଏଁ|これまでに|現時点で|hasta ahora|por ahora/iu },
  { id: "reportedly", re: /\breportedly\b|\breported(?:ly)?\b|\baccording to\b|कथित|बताया जा रहा|ವರದಿಯಾಗಿದೆ|கூறப்படுகிறது|مبینہ|とみられる|según/iu },
  { id: "alleged", re: /\ballege(?:d|dly|s)?\b|\baccused\b|कथित रूप से|आरोप|ಆರೋಪ|குற்றம் சாட்டப்|الزام|容疑|presunt/iu },
  { id: "expected", re: /\bexpected\b|\bforecast\b|\blikely\b|\bmay\b|\bcould\b|\bscheduled\b|\bwill\b|संभावना|अनुमान|ನಿರೀಕ್ಷೆ|எதிர்பார்க்கப்|متوقع|توقع|見込み|予定|se espera|previst/iu },
  { id: "near", re: /\bnear\b|\bnearby\b|\baround\b|\babout\b|\bapproximately\b|\bnearly\b|\balmost\b|के पास|लगभग|ಬಳಿ|ಸುಮಾರು|அருகே|சுமார்|قریب|付近|約|cerca de|alrededor/iu },
  { id: "officials-say", re: /\bofficials? (?:say|said|says)\b|\bpolice (?:say|said)\b|\baccording to (?:officials?|police|authorities)\b|अधिकारियों के अनुसार|अधिकारियों ने कहा|ಅಧಿಕಾರಿಗಳು ಹೇಳ|அதிகாரிகள் கூற|حکام کے مطابق|によると|según (?:las )?autoridades/iu },
  { id: "unconfirmed", re: /\bunconfirmed\b|\bnot (?:yet )?confirmed\b|पुष्टि नहीं|ದೃಢಪಟ್ಟಿಲ್ಲ|உறுதிப்படுத்தப்படவில்லை|تصدیق نہیں|未確認|sin confirmar/iu },
];

export const NEGATION_PATTERN =
  /\bno\b|\bnot\b|\bnone\b|\bnever\b|\bwithout\b|n't\b|\bnobody\b|\bzero\b|कोई\s+(?:\S+\s+)?नहीं|नहीं|न\b|ಯಾವುದೇ|ಇಲ್ಲ|ಆಗಿಲ್ಲ|இல்லை|எதுவும்|படவில்லை|வில்லை|کوئی|نہیں|কোনো|নেই|নি\b|లేదు|ఎటువంటి|ഇല്ല|നിന്നില്ല|नाही|કોઈ|નથી|ਕੋਈ|ਨਹੀਂ|କୌଣସି|ନାହିଁ|কোনো|নাই|なし|ない|ありません|いない|\bningún\b|\bninguna\b|\bno hay\b|\bsin\b/iu;

export const ATTRIBUTION_PATTERN =
  /\b(?:officials?|police|authorities|spokes(?:person|man|woman)|ministry|department|witness(?:es)?|residents?|agency)\b[^.]{0,40}\b(?:say|said|says|told|stated|confirmed|reported)\b|\baccording to\b|\b(?:said|says|told)\b|ने कहा|के अनुसार|ಹೇಳಿದ್ದಾರೆ|ತಿಳಿಸಿದ್ದಾರೆ|தெரிவித்த|கூறின|نے کہا|کے مطابق|によると|と発表|según|dijo|informó/iu;

export function detectQualifiers(s: string): string[] {
  return QUALIFIER_PATTERNS.filter((q) => q.re.test(s)).map((q) => q.id);
}
export function hasNegation(s: string): boolean {
  return NEGATION_PATTERN.test(s);
}
export function hasAttribution(s: string): boolean {
  return ATTRIBUTION_PATTERN.test(s);
}

/** Words in a clause that need independent evidence beyond what a picture shows. */
export function evidenceDemandingWords(clause: string): Array<{ text: string; needs: "time" | "count" | "location" | "action" | "attribution" | "depiction" }> {
  const out: Array<{ text: string; needs: "time" | "count" | "location" | "action" | "attribution" | "depiction" }> = [];
  const push = (re: RegExp, needs: (typeof out)[number]["needs"]) => {
    const m = re.exec(clause);
    if (m) out.push({ text: m[0], needs });
  };
  push(/\b(?:this (?:morning|afternoon|evening)|today|tonight|last night|yesterday|earlier today)\b/i, "time");
  // Clock times ("1:16 p.m.", "13:05", "1 p.m.") are time words, not counts.
  push(/\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|\b(?:[01]?\d|2[0-3]):[0-5]\d\b/i, "time");
  const masked = clause.replace(/\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|\b(?:[01]?\d|2[0-3]):[0-5]\d\b/gi, (x) => " ".repeat(x.length));
  { const m = /\b\d+(?:[.,]\d+)?\b|\b(?:two|three|four|five|six|seven|eight|nine|ten|dozens?|hundreds?)\b/i.exec(masked); if (m) out.push({ text: clause.slice(m.index, m.index + m[0].length), needs: "count" }); }
  push(/\b(?:this (?:photo(?:graph)?|image|picture|footage|video|clip) shows?|seen here|pictured|here you can see)\b/i, "depiction");
  push(/\b(?:officials?|police|authorities)\s+(?:say|said|says)\b|\baccording to\b/i, "attribution");
  push(/\b(?:evacuat\w+|burn\w*|collaps\w+|flood\w*|divert\w+|clos\w+|block\w+|rescu\w+|fled|injur\w+|kill\w+|arrest\w+)\b/i, "action");
  return out;
}

/** Does the narration make a claim about what the image itself shows? */
export function assertsDepiction(clause: string): boolean {
  return /\b(?:this|the) (?:photo(?:graph)?|image|picture|footage|video|clip)\s+(?:shows?|captures?|depicts?)\b|\bseen here\b|\bpictured\b|\bhere,? (?:you can see|we see)\b|इस (?:तस्वीर|फ़ोटो|वीडियो) में|この(?:写真|映像)|esta (?:foto|imagen)/iu.test(
    clause,
  );
}

/** Simple word-level diff (LCS) for revision comparison. */
export function wordDiff(a: string, b: string): Array<{ op: "same" | "del" | "add"; text: string }> {
  const ta = a.split(/(\s+)/).filter((x) => x.length);
  const tb = b.split(/(\s+)/).filter((x) => x.length);
  const n = ta.length;
  const m = tb.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = ta[i] === tb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Array<{ op: "same" | "del" | "add"; text: string }> = [];
  let i = 0;
  let j = 0;
  const push = (op: "same" | "del" | "add", text: string) => {
    const last = out[out.length - 1];
    if (last && last.op === op) last.text += text;
    else out.push({ op, text });
  };
  while (i < n && j < m) {
    if (ta[i] === tb[j]) {
      push("same", ta[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) push("del", ta[i++]);
    else push("add", tb[j++]);
  }
  while (i < n) push("del", ta[i++]);
  while (j < m) push("add", tb[j++]);
  return out;
}

/** Similarity of two sentences (0..1) by token overlap; used to keep sentence IDs stable across revisions. */
export function similarity(a: string, b: string): number {
  const tok = (x: string) => new Set(x.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const A = tok(a);
  const B = tok(b);
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return (2 * inter) / (A.size + B.size);
}

/** Anaphoric references whose meaning depends on an earlier sentence. */
export function hasAnaphora(s: string): boolean {
  return /\b(?:there|that area|the area|the site|the scene|nearby|it|they|those)\b|वहाँ|वहां|ಅಲ್ಲಿ|அங்கு|وہاں|そこ|allí|allá/iu.test(s);
}

export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}
