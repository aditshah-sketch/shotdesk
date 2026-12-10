// Shared helpers for the language-asset scripts (generate-messages, language-smoke, glyph-coverage).
// Run with: node --experimental-strip-types --no-warnings scripts/<name>.mts
import fs from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..");

export function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of [".env.local", ".env"]) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && !(m[1] in out)) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return { ...out, ...Object.fromEntries(Object.entries(process.env).filter(([, v]) => v != null)) as Record<string, string> };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastCall = 0;
export async function geminiJson(opts: { apiKey: string; model: string; system: string; user: string; maxOutputTokens?: number; minGapMs?: number }): Promise<unknown> {
  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const wait = Math.max(0, (opts.minGapMs ?? 3000) - (Date.now() - lastCall));
    if (wait) await sleep(wait);
    lastCall = Date.now();
    try {
      // Interactions API first (newer keys only accept it), then generateContent.
      const thinking = /^gemini-[3-9]/.test(opts.model);
      let res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": opts.apiKey },
        signal: AbortSignal.timeout(120_000),
        body: JSON.stringify({
          model: opts.model,
          system_instruction: opts.system,
          input: opts.user,
          response_mime_type: "application/json",
          generation_config: { temperature: 0.2, max_output_tokens: opts.maxOutputTokens ?? 16000, ...(thinking ? { thinking_level: "low" } : {}) },
          store: false,
        }),
      });
      let interactions = true;
      if (res.status === 404) {
        interactions = false;
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": opts.apiKey },
          signal: AbortSignal.timeout(120_000),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: opts.system }] },
            contents: [{ role: "user", parts: [{ text: opts.user }] }],
            generationConfig: { responseMimeType: "application/json", maxOutputTokens: opts.maxOutputTokens ?? 16000, temperature: 0.2, ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}) },
          }),
        });
      }
      const raw = await res.text();
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`HTTP ${res.status}: ${raw.slice(0, 160)}`);
        await sleep(attempt * 15_000);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 300)}`);
      let text = "";
      let finish = "";
      if (interactions) {
        const d = JSON.parse(raw) as { status?: string; steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> };
        finish = d.status ?? "";
        text = (d.steps ?? []).filter((x) => x.type === "model_output").flatMap((x) => x.content ?? []).filter((c) => c.text).map((c) => c.text).join("");
      } else {
        const d = JSON.parse(raw) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; finishReason?: string }> };
        const c = d.candidates?.[0];
        finish = c?.finishReason ?? "";
        text = (c?.content?.parts ?? []).filter((p) => !p.thought && p.text).map((p) => p.text).join("");
      }
      if (!text) throw new Error(`Empty response (${finish})`);
      try {
        return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      } catch {
        throw new Error(`Invalid JSON (finish ${finish}): ${text.slice(0, 120)}`);
      }
    } catch (e) {
      lastErr = e as Error;
      if (/HTTP 4(0[0-3]|04)/.test(lastErr.message)) break;
      await sleep(attempt * 5000);
    }
  }
  throw lastErr ?? new Error("unknown error");
}

// Unicode ranges per ISO 15924 script code used in languages.ts
export const SCRIPT_RANGES: Record<string, Array<[number, number]>> = {
  Deva: [[0x0900, 0x097f], [0xa8e0, 0xa8ff]],
  Beng: [[0x0980, 0x09ff]],
  Gujr: [[0x0a80, 0x0aff]],
  Guru: [[0x0a00, 0x0a7f]],
  Knda: [[0x0c80, 0x0cff]],
  Mlym: [[0x0d00, 0x0d7f]],
  Orya: [[0x0b00, 0x0b7f]],
  Taml: [[0x0b80, 0x0bff]],
  Telu: [[0x0c00, 0x0c7f]],
  Olck: [[0x1c50, 0x1c7f]],
  Mtei: [[0xabc0, 0xabff], [0xaae0, 0xaaff]],
  Arab: [[0x0600, 0x06ff], [0x0750, 0x077f], [0x08a0, 0x08ff], [0xfb50, 0xfdff], [0xfe70, 0xfeff]],
  Latn: [[0x0041, 0x024f], [0x1e00, 0x1eff]],
};

/** Share of letters (\p{L}\p{M}) that fall inside the expected script. */
export function scriptShare(text: string, script: string): number {
  const ranges = SCRIPT_RANGES[script];
  if (!ranges) return 1;
  let total = 0;
  let hit = 0;
  for (const ch of text.replace(/\{[a-zA-Z]+\}/g, "")) {
    if (!/[\p{L}\p{M}]/u.test(ch)) continue;
    // Ignore Latin letters for non-Latin scripts (brand/licence names like ShotDesk, CC BY) only when counting? No — count them, threshold handles it.
    total++;
    const cp = ch.codePointAt(0)!;
    if (ranges.some(([a, b]) => cp >= a && cp <= b)) hit++;
  }
  return total ? hit / total : 0;
}

const DIGIT_BLOCKS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x1c50, 0xabf0, 0xff10];
export function normalizeDigits(s: string): string {
  let out = "";
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    const b = DIGIT_BLOCKS.find((x) => cp >= x && cp <= x + 9);
    out += b !== undefined ? String(cp - b) : ch;
  }
  return out;
}

export function placeholders(s: string): string[] {
  return (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort();
}

/**
 * Letters/marks outside the expected script. Basic Latin letters are allowed in
 * non-Latin text (brand and licence names such as ShotDesk, CC BY, JSON).
 */
export function foreignLetters(text: string, script: string): string[] {
  const ranges = SCRIPT_RANGES[script];
  if (!ranges) return [];
  const bad = new Set<string>();
  for (const ch of text.replace(/\{[a-zA-Z]+\}/g, "")) {
    if (!/[\p{L}\p{M}]/u.test(ch)) continue;
    const cp = ch.codePointAt(0)!;
    if (ranges.some(([a, b]) => cp >= a && cp <= b)) continue;
    if (script !== "Latn" && ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a))) continue;
    if (script === "Latn" && cp >= 0x0300 && cp <= 0x036f) continue; // combining diacritics (e.g. Khasi, Mizo ṭ)
    if (cp === 0x200c || cp === 0x200d) continue;
    bad.add(ch);
  }
  return [...bad];
}
