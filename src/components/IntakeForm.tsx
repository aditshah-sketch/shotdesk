"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SOURCE_LANGUAGE_NAMES } from "@/lib/domain/languages";
import { api, makeT, setPref, type Dict } from "@/lib/client/t";
import { LanguagePicker } from "./LanguagePicker";
import { Badge, Button, Card, Field, inputCls } from "./ui";
import { IconFilm, IconMic, IconNews, IconShield } from "./icons";

const KINDS = [
  { key: "news", label: "Breaking news", icon: IconNews, placeholder: "Paste today's news script. For example: what happened, where, when, and who said what…" },
  { key: "entertainment", label: "Entertainment", icon: IconFilm, placeholder: "Paste an entertainment script: a premiere, concert, award show, launch or celebrity event…" },
  { key: "sport", label: "Sport & live events", icon: IconMic, placeholder: "Paste a sport or live-event script: the match, venue, result and key moments…" },
] as const;

type Caps = { live: boolean; gemini: boolean; geminiModel: string; webSearch: boolean; commons: boolean; openverse: boolean };

export function IntakeForm({ dict, uiTag, readerTag, capabilities }: { dict: Dict; uiTag: string; readerTag: string; capabilities: Caps }) {
  const t = makeT(dict);
  const router = useRouter();
  const [script, setScript] = useState("");
  const [declared, setDeclared] = useState<string>("");
  const [reader, setReader] = useState(readerTag);
  const [editorLang, setEditorLang] = useState(uiTag);
  const [refTime, setRefTime] = useState("");
  const [busy, setBusy] = useState<null | "live" | "fixture">(null);
  const [kind, setKind] = useState<(typeof KINDS)[number]["key"]>("news");
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setErr(null);
    setBusy("live");
    try {
      const r = await api<{ id: string }>("/api/stories", {
        json: { script, declaredLanguage: declared || null, editorLanguage: editorLang, readerTag: reader, referenceTime: refTime ? new Date(refTime).toISOString() : null, search: true },
      });
      router.push(`/stories/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  }

  async function fixture() {
    setErr(null);
    setBusy("fixture");
    try {
      const r = await api<{ id: string }>("/api/stories/fixture", { json: { readerTag: reader } });
      router.push(`/stories/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  }

  const k = KINDS.find((x) => x.key === kind)!;
  const sources: Array<[string, boolean, string]> = [
    ["AI script reading (Gemini)", capabilities.gemini, capabilities.gemini ? "on" : "rules only"],
    ["Live news feeds", capabilities.live, capabilities.live ? "on" : "off"],
    ["Paid web search (fallback)", capabilities.webSearch, capabilities.webSearch ? "on" : "off"],
    ["Wikimedia Commons", capabilities.commons, capabilities.commons ? "on" : "off"],
    ["Openverse", capabilities.openverse, capabilities.openverse ? "on" : "off"],
  ];
  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_21rem]">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-paper/60 px-5 py-3" lang="en" dir="ltr">
          <h2 className="font-display text-[15px] font-bold">New story</h2>
          <div role="radiogroup" aria-label="Story type" className="flex flex-wrap gap-1 rounded-lg bg-surface p-1 ring-1 ring-rule">
            {KINDS.map((x) => (
              <button
                key={x.key}
                type="button"
                role="radio"
                aria-checked={kind === x.key}
                onClick={() => setKind(x.key)}
                className={
                  kind === x.key
                    ? "inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1 text-[12.5px] font-semibold text-white"
                    : "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12.5px] font-medium text-ink-2 hover:bg-accent-soft"
                }
              >
                <x.icon size={14} /> {x.label}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-5 p-5">
        <Field label="Script" htmlFor="script" hint="Any language. Each sentence becomes a line in the shot list. 20–8000 characters.">
          <textarea id="script" rows={9} className={inputCls} value={script} onChange={(e) => setScript(e.target.value)} placeholder={k.placeholder} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Script language" htmlFor="declared" hint="Leave on auto-detect unless detection gets it wrong. This is not the reader language.">
            <select id="declared" className={inputCls} value={declared} onChange={(e) => setDeclared(e.target.value)}>
              <option value="">Detect automatically</option>
              {Object.entries(SOURCE_LANGUAGE_NAMES)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Script written at (optional)" htmlFor="ref" hint="Words like “this morning” are read against this moment in the incident's own time zone. Default: now.">
            <input id="ref" type="datetime-local" className={inputCls} value={refTime} onChange={(e) => setRefTime(e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <LanguagePicker t={t} label={t("lang.reading")} value={reader} onChange={setReader} pref="sd_reader_lang" />
          <LanguagePicker
            t={t}
            label={t("lang.editor")}
            value={editorLang}
            pref="sd_ui_lang"
            onChange={(tag) => {
              setEditorLang(tag);
              setPref("sd_ui_lang", tag);
              router.refresh();
            }}
          />
        </div>
        <details className="rounded-lg bg-paper px-3 py-2 text-[13px] text-ink-2">
          <summary className="cursor-pointer font-medium text-ink">How languages work</summary>
          <p className="mt-2">
            Five things stay separate: <b>where the event happened</b> (worked out from the script), <b>the script language</b>, <b>the languages we search in</b> (the ones used at the scene, plus English), <b>this interface&apos;s language</b>, and <b>the reader&apos;s language and writing system</b>. Choosing Tamil
            for readers never makes us search in Tamil for an event in Japan.
          </p>
        </details>
        {err ? (
          <p role="alert" className="rounded-md bg-red-bg p-3 text-sm text-red-fg">
            {err}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={submit} disabled={busy !== null || script.trim().length < 20}>
            {busy === "live" ? "Reading the script…" : "Find visuals"}
          </Button>
          <Button variant="secondary" onClick={fixture} disabled={busy !== null}>
            {busy === "fixture" ? "Loading…" : "Try the demo story"}
          </Button>
          <span className="text-[12px] text-ink-3">The demo is a labelled, fictional story and makes no live calls.</span>
        </div>
        </div>
      </Card>
      <aside className="space-y-4" lang="en" dir="ltr">
        <Card className="p-4">
          <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">Live sources</h2>
          <ul className="mt-3 space-y-2 text-[13px]">
            {sources.map(([name, on, state]) => (
              <li key={name} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className={on ? "size-2 rounded-full bg-green-fg" : "size-2 rounded-full bg-grey-fg/50"} aria-hidden="true" />
                  {name}
                </span>
                <span className={on ? "text-[12px] font-medium text-green-fg" : "text-[12px] text-ink-3"}>{state}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] leading-snug text-ink-3">Public pages and openly licensed archives only. Not a whole-Internet search, and a result is never proof a picture is authentic.</p>
        </Card>
        <Card className="p-4 text-[13px] text-ink-2">
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-wide text-ink-3">
            <IconShield size={15} /> Rights labels
          </h2>
          <ul className="mt-3 space-y-2.5">
            <li>
              <Badge tone="green">● {t("rights.green")}</Badge>
              <span className="mt-0.5 block text-[12.5px]">Public domain or CC0</span>
            </li>
            <li>
              <Badge tone="blue">◆ {t("rights.blue")}</Badge>
              <span className="mt-0.5 block text-[12.5px]">Open licence, or permission for this story. Credit required</span>
            </li>
            <li>
              <Badge tone="yellow">▲ {t("rights.yellow")}</Badge>
              <span className="mt-0.5 block text-[12.5px]">Held out of export until an editor records a reason</span>
            </li>
            <li>
              <Badge tone="grey">↗ {t("rights.link-only")}</Badge>
              <span className="mt-0.5 block text-[12.5px]">Social posts: a credited link, never the media</span>
            </li>
            <li>
              <Badge tone="red">✕ Rejected</Badge>
              <span className="mt-0.5 block text-[12.5px]">Agency, stock, other outlets, AI-generated or old pictures. Always listed with the reason</span>
            </li>
          </ul>
        </Card>
      </aside>
    </div>
  );
}
