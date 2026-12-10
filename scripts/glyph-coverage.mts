// Glyph coverage check for every language/script tag.
//   node --experimental-strip-types --no-warnings scripts/glyph-coverage.mts
// Downloads the Noto TTFs the app uses (Google Fonts, cached in .data/fonts/)
// and checks that every codepoint in each machine-draft UI catalogue and in the
// smoke-test translations is present in the tag's font (or in Noto Sans as the
// Latin/digit/punctuation fallback). Coverage is NOT the same as correct
// shaping (joining, conjuncts, Nastaliq line breaking) — that needs rendered
// output inspected by a fluent reader.
import fs from "node:fs";
import path from "node:path";
import * as fontkit from "fontkit";
import { LANGUAGES } from "../src/lib/domain/languages.ts";
import { ROOT } from "./lib-script-tools.mts";

const FONT_FAMILIES: Record<string, string> = {
  latn: "Noto Sans",
  deva: "Noto Sans Devanagari",
  beng: "Noto Sans Bengali",
  gujr: "Noto Sans Gujarati",
  guru: "Noto Sans Gurmukhi",
  knda: "Noto Sans Kannada",
  mlym: "Noto Sans Malayalam",
  orya: "Noto Sans Oriya",
  taml: "Noto Sans Tamil",
  telu: "Noto Sans Telugu",
  olck: "Noto Sans Ol Chiki",
  mtei: "Noto Sans Meetei Mayek",
  arab: "Noto Nastaliq Urdu",
  arabNaskh: "Noto Naskh Arabic",
  jpan: "Noto Sans JP",
};

const CACHE = path.join(ROOT, ".data/fonts");
fs.mkdirSync(CACHE, { recursive: true });

async function fontFile(family: string): Promise<string> {
  const file = path.join(CACHE, `${family.replace(/\s+/g, "")}.ttf`);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) return file;
  // A plain (non-browser) client gets full, unsubsetted TTFs from the CSS API.
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}`, { signal: AbortSignal.timeout(20_000) })).text();
  const url = /src:\s*url\((https:[^)]+\.ttf)\)/.exec(css)?.[1];
  if (!url) throw new Error(`No TTF URL for ${family}: ${css.slice(0, 120)}`);
  const buf = Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(60_000) })).arrayBuffer());
  fs.writeFileSync(file, buf);
  return file;
}

type Font = { hasGlyphForCodePoint(cp: number): boolean };
const fonts: Record<string, Font> = {};
for (const [key, fam] of Object.entries(FONT_FAMILIES)) {
  const f = await fontFile(fam);
  fonts[key] = fontkit.create(fs.readFileSync(f)) as unknown as Font;
  console.log(`font ${key}: ${fam}`);
}

const caps = fs.existsSync(path.join(ROOT, "src/lib/i18n/capabilities.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "src/lib/i18n/capabilities.json"), "utf8")) : { languages: {} };
const SKIP = new RegExp("[\\s\\u200b-\\u200f\\u2028-\\u202e\\u2060\\ufeff]", "u");

const out: Record<string, unknown> = {};
for (const l of LANGUAGES) {
  for (const s of l.scripts) {
    if (s.tag === "en") continue;
    const msgFile = path.join(ROOT, "src/lib/i18n/messages", `${s.tag}.json`);
    const msgs = fs.existsSync(msgFile) ? (JSON.parse(fs.readFileSync(msgFile, "utf8")).messages as Record<string, string>) : {};
    const samples = ((caps.languages?.[s.tag]?.samples ?? []) as Array<{ translation: string | null }>).map((x) => x.translation ?? "");
    const text = [...Object.values(msgs), ...samples].join(" ");
    const primary = fonts[s.font];
    const fallback = fonts.latn;
    const cps = new Set<number>();
    for (const ch of text) if (!SKIP.test(ch)) cps.add(ch.codePointAt(0)!);
    const missing: string[] = [];
    let viaFallback = 0;
    for (const cp of cps) {
      if (primary?.hasGlyphForCodePoint(cp)) continue;
      if (fallback.hasGlyphForCodePoint(cp)) {
        viaFallback++;
        continue;
      }
      // CJK names inside Indic text are rendered by the JP fallback font in the app
      if (fonts.jpan.hasGlyphForCodePoint(cp)) {
        viaFallback++;
        continue;
      }
      missing.push(`U+${cp.toString(16).toUpperCase().padStart(4, "0")} ${String.fromCodePoint(cp)}`);
    }
    out[s.tag] = {
      font: FONT_FAMILIES[s.font] ?? s.font,
      textSources: { uiKeys: Object.keys(msgs).length, smokeSamples: samples.filter(Boolean).length },
      codepointsChecked: cps.size,
      coveredByFallback: viaFallback,
      missing,
    };
    console.log(`${missing.length ? "MISS" : "OK  "} ${s.tag.padEnd(9)} ${FONT_FAMILIES[s.font]} cps=${cps.size}${missing.length ? " missing=" + missing.join(" ") : ""}`);
  }
}
const doc = {
  generatedAt: new Date().toISOString(),
  method: "Codepoint coverage of the app's Noto fonts (Google Fonts TTFs) for every character in each machine-draft UI catalogue and smoke-test translation. Coverage only — not shaping, joining, line-breaking or legibility, which require inspecting rendered output.",
  languages: out,
};
fs.writeFileSync(path.join(ROOT, "src/lib/i18n/glyph-coverage.json"), JSON.stringify(doc, null, 1) + "\n");
console.log("wrote src/lib/i18n/glyph-coverage.json");
