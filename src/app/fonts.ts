import {
  Noto_Sans,
  Plus_Jakarta_Sans,
  Noto_Sans_Devanagari,
  Noto_Sans_Bengali,
  Noto_Sans_Gujarati,
  Noto_Sans_Gurmukhi,
  Noto_Sans_Kannada,
  Noto_Sans_Malayalam,
  Noto_Sans_Oriya,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
  Noto_Nastaliq_Urdu,
  Noto_Naskh_Arabic,
  Noto_Sans_Ol_Chiki,
  Noto_Sans_Meetei_Mayek,
  Noto_Sans_JP,
} from "next/font/google";

// One font per writing system. Only Latin is preloaded; script fonts load on
// demand via unicode-range when text in that script is on the page.
export const latn = Noto_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-latn", display: "swap" });
export const display = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap", weight: ["500", "600", "700", "800"] });
export const deva = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-deva", display: "swap", preload: false });
export const beng = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-beng", display: "swap", preload: false });
export const gujr = Noto_Sans_Gujarati({ subsets: ["gujarati"], variable: "--font-gujr", display: "swap", preload: false });
export const guru = Noto_Sans_Gurmukhi({ subsets: ["gurmukhi"], variable: "--font-guru", display: "swap", preload: false });
export const knda = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-knda", display: "swap", preload: false });
export const mlym = Noto_Sans_Malayalam({ subsets: ["malayalam"], variable: "--font-mlym", display: "swap", preload: false });
export const orya = Noto_Sans_Oriya({ subsets: ["oriya"], variable: "--font-orya", display: "swap", preload: false });
export const taml = Noto_Sans_Tamil({ subsets: ["tamil"], variable: "--font-taml", display: "swap", preload: false });
export const telu = Noto_Sans_Telugu({ subsets: ["telugu"], variable: "--font-telu", display: "swap", preload: false });
export const arab = Noto_Nastaliq_Urdu({ subsets: ["arabic"], variable: "--font-arab", weight: ["400", "700"], display: "swap", preload: false });
export const arabNaskh = Noto_Naskh_Arabic({ subsets: ["arabic"], variable: "--font-arabnaskh", weight: ["400", "700"], display: "swap", preload: false });
export const olck = Noto_Sans_Ol_Chiki({ subsets: ["ol-chiki"], variable: "--font-olck", weight: ["400", "700"], display: "swap", preload: false });
export const mtei = Noto_Sans_Meetei_Mayek({ subsets: ["meetei-mayek"], variable: "--font-mtei", display: "swap", preload: false });
export const jpan = Noto_Sans_JP({ subsets: ["latin"], variable: "--font-jpan", display: "swap", preload: false });

export const fontVariables = [latn, display, deva, beng, gujr, guru, knda, mlym, orya, taml, telu, arab, arabNaskh, olck, mtei, jpan].map((f) => f.variable).join(" ");
