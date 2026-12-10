import "server-only";
import fs from "node:fs";
import path from "node:path";
import { EN, type MessageKey } from "./en";
import { LANGUAGES, resolveTag } from "@/lib/domain/languages";

// Interface strings and measured capabilities, read at runtime from files
// produced by scripts/generate-messages.mts and scripts/language-smoke.mts.

const DIR = path.join(process.cwd(), "src", "lib", "i18n");

export interface MessagesFile {
  meta: { tag: string; status: "machine-draft" | "reviewed" | "failed"; model?: string; generatedAt?: string; reviewedBy?: string };
  messages: Record<string, string>;
}

const cache = new Map<string, { at: number; v: MessagesFile | null }>();

export function readMessages(tag: string): MessagesFile | null {
  const c = cache.get(tag);
  if (c && Date.now() - c.at < 30_000) return c.v;
  let v: MessagesFile | null = null;
  try {
    const f = path.join(DIR, "messages", `${tag.replace(/[^a-zA-Z-]/g, "")}.json`);
    if (fs.existsSync(f)) {
      v = JSON.parse(fs.readFileSync(f, "utf8")) as MessagesFile;
      if (v.meta.status === "failed" || !Object.keys(v.messages).length) v = null;
    }
  } catch {
    v = null;
  }
  cache.set(tag, { at: Date.now(), v });
  return v;
}

export interface UiStrings {
  tag: string;
  /** "en" when interface text is missing for the requested tag (shown with an explicit notice) */
  uiTag: string;
  status: "base" | "machine-draft" | "reviewed" | "missing";
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  dict: Record<string, string>;
}

export function uiStrings(tag: string): UiStrings {
  const r = resolveTag(tag);
  const norm = r?.script.tag ?? "en";
  let dict: Record<string, string> = { ...EN };
  let status: UiStrings["status"] = "base";
  let uiTag = "en";
  if (norm !== "en") {
    const m = readMessages(norm);
    if (m) {
      dict = { ...EN, ...m.messages };
      status = m.meta.status === "reviewed" ? "reviewed" : "machine-draft";
      uiTag = norm;
    } else status = "missing";
  }
  const t = (key: MessageKey, vars?: Record<string, string | number>) => {
    let s = dict[key as string] ?? (EN as Record<string, string>)[key as string] ?? String(key);
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
  return { tag: norm, uiTag, status, t, dict };
}

// ── Measured capabilities ──────────────────────────────────────────────────
export interface SmokeEntry {
  interface: "machine-draft" | "failed" | "none";
  machineTranslation: "passed-smoke" | "failed-smoke" | "error";
  checks?: Record<string, boolean | null>;
  error?: string | null;
}
interface CapFile {
  generatedAt: string;
  model: string;
  method: string;
  languages: Record<string, SmokeEntry>;
}
interface GlyphFile {
  [tag: string]: { font: string; codepointsChecked: number; missing: string[] };
}

function readJson<T>(name: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8")) as T;
  } catch {
    return null;
  }
}

export interface LanguageCapability {
  tag: string;
  language: string;
  nativeName: string;
  script: string;
  dir: "ltr" | "rtl";
  group: string;
  interface: "base" | "machine-draft" | "reviewed" | "none";
  scriptInput: "unicode-text-input";
  machineTranslation: "passed-smoke" | "failed-smoke" | "not-tested" | "error";
  humanAuthoring: "available";
  humanReview: "none-recorded" | "recorded";
  captions: "glyphs-covered" | "glyphs-missing" | "not-checked";
  export: "srt-vtt-txt";
  glyphMissing: string[];
  smokeChecks: Record<string, boolean | null> | null;
  measuredAt: string | null;
}

export function capabilities(reviewedTags: Set<string> = new Set()): { rows: LanguageCapability[]; method: string | null; model: string | null; generatedAt: string | null } {
  const cap = readJson<CapFile>("capabilities.json");
  const glyph = readJson<GlyphFile>("glyph-coverage.json");
  const rows: LanguageCapability[] = [];
  for (const l of LANGUAGES) {
    for (const s of l.scripts) {
      const m = s.tag === "en" ? null : readMessages(s.tag);
      const smoke = cap?.languages[s.tag];
      const g = glyph?.[s.tag];
      rows.push({
        tag: s.tag,
        language: l.englishName,
        nativeName: l.nativeName,
        script: s.englishName,
        dir: s.dir,
        group: l.group,
        interface: s.tag === "en" ? "base" : m ? (m.meta.status === "reviewed" ? "reviewed" : "machine-draft") : "none",
        scriptInput: "unicode-text-input",
        machineTranslation: s.tag === "en" ? "passed-smoke" : smoke ? smoke.machineTranslation : "not-tested",
        humanAuthoring: "available",
        humanReview: reviewedTags.has(s.tag) ? "recorded" : "none-recorded",
        captions: g ? (g.missing.length ? "glyphs-missing" : "glyphs-covered") : "not-checked",
        export: "srt-vtt-txt",
        glyphMissing: g?.missing ?? [],
        smokeChecks: smoke?.checks ?? null,
        measuredAt: cap?.generatedAt ?? null,
      });
    }
  }
  return { rows, method: cap?.method ?? null, model: cap?.model ?? null, generatedAt: cap?.generatedAt ?? null };
}

/** Can the machine-translation provider be used for this edition tag? */
export function machineTranslationUsable(tag: string): { ok: boolean; reason: string | null } {
  if (tag === "en") return { ok: true, reason: null };
  const cap = readJson<CapFile>("capabilities.json");
  const e = cap?.languages[tag];
  if (!e) return { ok: true, reason: "Machine translation for this language has not been smoke-tested; output is held for checks and review." };
  if (e.machineTranslation === "passed-smoke") return { ok: true, reason: null };
  return { ok: false, reason: `Automatic translation into this language failed our accuracy smoke test (${e.machineTranslation}).` };
}
