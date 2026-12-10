"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, makeT, setPref, type Dict } from "@/lib/client/t";
import { LanguagePicker } from "./LanguagePicker";
import { Button } from "./ui";

// Switching language only changes the edition shown. It never starts a new
// incident search, and it never silently swaps in another language.
export function ReaderControls({ storyId, tag, dict, hasEdition, status, mtOk, isFixture }: { storyId: string; tag: string; dict: Dict; hasEdition: boolean; status: string | null; mtOk: boolean; isFixture: boolean }) {
  const t = makeT(dict);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const needsEdition = (!hasEdition || status === "stale");
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-rule bg-surface p-3">
      <LanguagePicker
        t={t}
        label={t("lang.reading")}
        value={tag}
        compact
        onChange={(nt) => {
          setPref("sd_reader_lang", nt);
          router.push(`/read/${storyId}?lang=${encodeURIComponent(nt)}`);
        }}
      />
      <div className="flex flex-wrap gap-2">
        {needsEdition && (mtOk || isFixture) ? (
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMsg(t("reader.generating"));
              try {
                await api(`/api/stories/${storyId}/editions`, { json: { tag, action: status === "stale" ? "regenerate" : "generate" } });
                router.refresh();
                setMsg(null);
              } catch (e) {
                setMsg((e as Error).message);
              }
              setBusy(false);
            }}
          >
            {busy ? t("reader.generating") : t("reader.generate")}
          </Button>
        ) : null}
        {tag !== "en" && status !== "reviewed" ? (
          <Button
            variant="secondary"
            onClick={async () => {
              await api(`/api/stories/${storyId}/editions`, { json: { tag, action: "request-human" } });
              setMsg(t("reader.requestRecorded"));
            }}
          >
            {t("reader.requestHuman")}
          </Button>
        ) : null}
        <Button variant="ghost" onClick={() => router.push(`/read/${storyId}?lang=${encodeURIComponent(tag)}&original=1`)}>
          {t("reader.showOriginalLabelled")}
        </Button>
      </div>
      {msg ? (
        <p role="status" className="w-full text-[13px] text-ink-2">
          {msg}
        </p>
      ) : null}
    </div>
  );
}
