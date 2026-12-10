"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SOURCE_LANGUAGE_NAMES } from "@/lib/domain/languages";
import { api, makeT, setPref, type Dict } from "@/lib/client/t";
import { LanguagePicker } from "./LanguagePicker";
import { Badge, Button, Card, Field, inputCls } from "./ui";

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

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
      <Card className="space-y-5 p-5">
        <Field label="Script" htmlFor="script" hint="Any language. Each sentence becomes a line in the shot list. 20–8000 characters.">
          <textarea id="script" rows={10} className={inputCls} value={script} onChange={(e) => setScript(e.target.value)} placeholder="Paste the news script for today's incident…" />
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
        <p className="rounded-md bg-paper p-3 text-[13px] text-ink-2">
          Five things stay separate: <b>where the incident happened</b> (worked out from the script), <b>the script language</b>, <b>the languages we search in</b> (the ones used at the scene, plus English), <b>this interface&apos;s language</b>, and <b>the reader&apos;s language and writing system</b>. Choosing Tamil
          for readers never makes us search in Tamil for an incident in Japan.
        </p>
        {err ? (
          <p role="alert" className="rounded-md bg-red-bg p-3 text-sm text-red-fg">
            {err}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button onClick={submit} disabled={busy !== null || script.trim().length < 20}>
            {busy === "live" ? "Reading the script…" : "Find visuals"}
          </Button>
          <Button variant="secondary" onClick={fixture} disabled={busy !== null}>
            {busy === "fixture" ? "Loading…" : "Open the labelled fixture demo"}
          </Button>
        </div>
      </Card>
      <aside className="space-y-3">
        <Card className="p-4">
          <h2 className="text-sm font-semibold">Providers on this server</h2>
          <ul className="mt-2 space-y-1.5 text-[13px]">
            <li className="flex justify-between gap-2">
              Script analysis (Gemini) <Badge tone={capabilities.gemini ? "green" : "grey"}>{capabilities.gemini ? "configured" : "off — rules only"}</Badge>
            </li>
            <li className="flex justify-between gap-2">
              Web news search <Badge tone={capabilities.webSearch ? "green" : "grey"}>{capabilities.webSearch ? "configured" : "not configured"}</Badge>
            </li>
            <li className="flex justify-between gap-2">
              Wikimedia Commons <Badge tone={capabilities.commons ? "green" : "grey"}>{capabilities.commons ? "live" : "off"}</Badge>
            </li>
            <li className="flex justify-between gap-2">
              Openverse <Badge tone={capabilities.openverse ? "green" : "grey"}>{capabilities.openverse ? "live" : "off"}</Badge>
            </li>
          </ul>
          <p className="mt-3 text-[12px] text-ink-3">Searches only public pages and openly licensed archives. It does not search the whole Internet, and a result is never proof a picture is authentic.</p>
        </Card>
        <Card className="p-4 text-[13px] text-ink-2">
          <h2 className="text-sm font-semibold text-ink">Rights labels</h2>
          <ul className="mt-2 space-y-2">
            <li>
              <Badge tone="green">● {t("rights.green")}</Badge> public domain / CC0
            </li>
            <li>
              <Badge tone="blue">◆ {t("rights.blue")}</Badge> open licence or written permission for this story
            </li>
            <li>
              <Badge tone="yellow">▲ {t("rights.yellow")}</Badge> kept out of export until an editor records a reason
            </li>
            <li>
              <Badge tone="grey">↗ {t("rights.link-only")}</Badge> social posts: a credited text link, never the media
            </li>
          </ul>
        </Card>
      </aside>
    </div>
  );
}
