"use client";

import { useId, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { LANGUAGES, resolveTag, searchLanguages, type LanguageEntry } from "@/lib/domain/languages";
import { api, setPref, type T } from "@/lib/client/t";
import { Button, inputCls } from "./ui";

// Searchable language picker. Names are shown in their own scripts (with the
// right lang/dir attributes so fonts and screen readers behave), alternate
// spellings are searchable, the script is a separate choice where a language
// has several, and unlisted languages can be requested by name.

export function LanguagePicker({
  value,
  onChange,
  t,
  label,
  pref = "sd_reader_lang",
  compact = false,
  includeEnglish = true,
}: {
  value: string;
  onChange: (tag: string) => void;
  t: T;
  label: string;
  pref?: "sd_reader_lang" | "sd_ui_lang";
  compact?: boolean;
  includeEnglish?: boolean;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [requestName, setRequestName] = useState("");
  const [requested, setRequested] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const current = resolveTag(value);
  const pool = includeEnglish ? LANGUAGES : LANGUAGES.filter((l) => l.code !== "en");
  const results = useMemo(() => searchLanguages(q, pool), [q, pool]);

  function pick(l: LanguageEntry, scriptTag?: string) {
    const tag = scriptTag ?? l.defaultTag;
    setPref(pref, tag);
    onChange(tag);
    setOpen(false);
    setQ("");
  }

  return (
    <div className={clsx("relative", compact ? "w-full sm:w-80" : "w-full")}>
      <label htmlFor={`${id}-input`} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => {
            setOpen((o) => !o);
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          className="flex min-h-11 flex-1 items-center justify-between gap-3 rounded-md border border-rule-2 bg-surface px-3 text-left hover:border-ink-3"
        >
          <span className="flex min-w-0 items-baseline gap-2">
            <span lang={current?.script.tag} dir={current?.script.dir} className="truncate text-[17px] font-semibold">
              {current?.language.nativeName ?? value}
            </span>
            <span className="truncate text-[13px] text-ink-3">
              {current?.language.englishName}
              {current && current.language.scripts.length > 1 ? ` · ${current.script.englishName}` : ""}
            </span>
          </span>
          <span aria-hidden className="text-ink-3">
            ▾
          </span>
        </button>
      </div>
      {current && current.language.scripts.length > 1 ? (
        <fieldset className="mt-2">
          <legend className="text-[12.5px] text-ink-3">{t("lang.script")}</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {current.language.scripts.map((s) => (
              <button
                key={s.tag}
                type="button"
                aria-pressed={s.tag === current.script.tag}
                onClick={() => pick(current.language, s.tag)}
                className={clsx("rounded-full border px-2.5 py-1 text-[13px]", s.tag === current.script.tag ? "border-ink bg-ink text-white" : "border-rule-2 bg-surface hover:border-ink-3")}
              >
                <span lang={s.tag} dir={s.dir}>
                  {s.nativeName}
                </span>
                <span className="ml-1 opacity-70">({s.englishName})</span>
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
      {open ? (
        <div id={`${id}-panel`} className="absolute z-40 mt-2 w-full min-w-[min(100vw-2rem,22rem)] rounded-lg border border-rule-2 bg-surface p-2 shadow-xl">
          <input
            ref={inputRef}
            id={`${id}-input`}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={results[active] ? `${id}-opt-${results[active].code}` : undefined}
            aria-autocomplete="list"
            className={inputCls}
            placeholder={t("lang.search")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter" && results[active]) {
                e.preventDefault();
                pick(results[active]);
              } else if (e.key === "Escape") setOpen(false);
            }}
          />
          <ul id={`${id}-list`} role="listbox" aria-label={label} className="mt-2 max-h-80 overflow-y-auto">
            {results.map((l, i) => (
              <li
                key={l.code}
                id={`${id}-opt-${l.code}`}
                role="option"
                aria-selected={current?.language.code === l.code}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(l)}
                className={clsx("flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2.5 py-2", i === active ? "bg-paper" : "", current?.language.code === l.code && "font-semibold")}
              >
                <span lang={l.defaultTag} dir={l.scripts[0].dir} className="text-[16px]">
                  {l.nativeName}
                </span>
                <span className="shrink-0 text-right text-[12.5px] text-ink-3">
                  {l.englishName}
                  {l.scripts.length > 1 ? ` · ${l.scripts.length} scripts` : ""}
                  {l.group === "additional" ? " · +" : ""}
                </span>
              </li>
            ))}
            {!results.length ? <li className="px-2.5 py-2 text-sm text-ink-3">{t("lang.noMatch", { q })}</li> : null}
          </ul>
          <form
            className="mt-2 border-t border-rule pt-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!requestName.trim()) return;
              await api("/api/languages", { json: { name: requestName.trim(), note: null } });
              setRequested(requestName.trim());
              setRequestName("");
            }}
          >
            <label htmlFor={`${id}-req`} className="text-[12.5px] font-medium text-ink-2">
              {t("lang.notListed")}
            </label>
            <div className="mt-1 flex gap-2">
              <input id={`${id}-req`} className={clsx(inputCls, "py-1.5 text-sm")} placeholder={t("lang.requestPlaceholder")} value={requestName} onChange={(e) => setRequestName(e.target.value)} />
              <Button type="submit" variant="secondary" className="min-h-9 shrink-0 px-3">
                {t("lang.request")}
              </Button>
            </div>
            {requested ? (
              <p role="status" className="mt-1 text-[12.5px] text-green-fg">
                {t("lang.requested")} ({requested})
              </p>
            ) : null}
          </form>
        </div>
      ) : null}
      <p className="mt-1 text-[12px] text-ink-3">{t("lang.remembered")}</p>
    </div>
  );
}
