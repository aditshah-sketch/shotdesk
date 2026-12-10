// Source families: several publishers repeating one original report are one
// source, not corroboration. Grouping signals (conservative):
//  - explicit wire/agency credit in the text ("— PTI", "(Reuters)", "共同通信")
//  - a shared canonical origin URL
//  - near-identical opening text
import { similarity } from "./text";
import { detectAgency, hostOf } from "./rights";

export interface FamilyInput {
  id: string;
  url: string;
  publisher: string | null;
  title: string | null;
  excerpt: string | null;
  originUrl?: string | null;
}

export function assignSourceFamilies(items: FamilyInput[]): Map<string, string> {
  const fam = new Map<string, string>();
  const reps: Array<{ family: string; text: string; origin: string | null; agency: string | null }> = [];
  for (const it of items) {
    const text = `${it.title ?? ""} ${it.excerpt ?? ""}`.trim();
    const agency = detectAgency(it.excerpt, it.title);
    const origin = it.originUrl ?? null;
    let family: string | null = null;
    for (const r of reps) {
      if ((origin && r.origin === origin) || (agency && r.agency === agency) || (text.length > 40 && similarity(text, r.text) >= 0.8)) {
        family = r.family;
        break;
      }
    }
    if (!family) {
      family = agency ? `wire:${agency.toLowerCase()}` : origin ? `origin:${hostOf(origin)}` : `pub:${hostOf(it.url) ?? it.id}`;
      // ensure uniqueness for distinct publisher families
      if (reps.some((r) => r.family === family)) family = `${family}#${it.id}`;
      reps.push({ family, text, origin, agency });
    }
    fam.set(it.id, family);
  }
  return fam;
}

export function countIndependentFamilies(families: Iterable<string>): number {
  return new Set(families).size;
}
