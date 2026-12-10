"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import type { StoryView } from "@/lib/server/services/view";
import { api, makeT, type Dict } from "@/lib/client/t";
import { languageLabel } from "@/lib/domain/languages";
import { describeTime } from "@/lib/domain/time";
import { TAXONOMY } from "@/lib/domain/taxonomy";
import { Badge, Button, Card, inputCls } from "../ui";
import { LanguagePicker } from "../LanguagePicker";
import { ShotList } from "./ShotList";
import { ChangesPanel, ContributorPanel, EditionsPanel, ExportPanel, RejectedPanel } from "./Panels";

export type V = StoryView;
export type Act = (fn: () => Promise<unknown>, okMsg?: string) => Promise<boolean>;

const TABS = [
  ["shots", "Shot list"],
  ["rejected", "Rejected & link-only"],
  ["changes", "What changed?"],
  ["contributors", "Missing shots"],
  ["editions", "Language editions"],
  ["export", "Export"],
] as const;
type Tab = (typeof TABS)[number][0];

export function Workspace({ initial, dict }: { initial: V; dict: Dict }) {
  const t = makeT(dict);
  const [v, setV] = useState<V>(initial);
  const [tab, setTab] = useState<Tab>("shots");
  const [toast, setToast] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  // The name is a local convenience only; read it lazily on the client.
  const [editor, setEditor] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem("sd_editor_name") ?? "";
    } catch {
      return "";
    }
  });
  const [readerTag, setReaderTag] = useState(initial.story.defaultReaderTag);
  const id = v.story.id;


  const refresh = useCallback(async () => {
    const nv = await api<V>(`/api/stories/${id}`);
    setV(nv);
    return nv;
  }, [id]);

  const latestRun = v.runs[v.runs.length - 1] ?? null;
  const running = latestRun?.state === "running";
  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => void refresh().catch(() => {}), 2500);
    return () => clearInterval(h);
  }, [running, refresh]);

  const act: Act = async (fn, okMsg) => {
    try {
      await fn();
      await refresh();
      if (okMsg) setToast({ tone: "ok", text: okMsg });
      return true;
    } catch (e) {
      setToast({ tone: "err", text: (e as Error).message });
      await refresh().catch(() => {});
      return false;
    }
  };

  const editorName = editor.trim() || "Editor";

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      {v.story.mode === "fixture" ? (
        <p className="mb-4 rounded-md border border-yellow-fg/30 bg-yellow-bg px-3 py-2 text-sm font-medium text-yellow-fg" role="note">
          {v.story.fixtureLabel ?? "FIXTURE"} — every source, image and translation on this page is fixture or recorded data. No live provider was called.
        </p>
      ) : null}
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] text-ink-3">
            Revision {v.revision.no} · script in {languageLabel(v.story.scriptLanguage)} · analysis: {v.story.analysisMethod}
            {v.story.analysisModel ? ` (${v.story.analysisModel})` : ""}
            {v.story.analysisError ? ` · model unavailable, rules used: ${v.story.analysisError}` : ""}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold leading-tight">{v.story.title}</h1>
        </div>
        <div className="flex items-end gap-2">
          <LanguagePicker t={t} label="Reader edition" value={readerTag} onChange={setReaderTag} compact />
          <Link href={`/read/${id}?lang=${encodeURIComponent(readerTag)}`} className="inline-flex min-h-11 items-center rounded-md bg-ink px-4 text-sm font-medium text-white hover:bg-ink-2" target="_blank">
            Open reader ↗
          </Link>
        </div>
      </div>

      <IncidentHeader v={v} act={act} />
      <SearchStatus v={v} act={act} />

      <div className="mt-5 flex flex-wrap items-center gap-3 border-b border-rule">
        <div role="tablist" aria-label="Workspace" className="-mb-px flex flex-wrap gap-1">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={clsx("border-b-2 px-3 py-2 text-sm font-medium", tab === k ? "border-accent text-ink" : "border-transparent text-ink-3 hover:text-ink")}
            >
              {label}
              {k === "rejected" ? ` (${v.assets.filter((a) => ["excluded", "hold", "link-only"].includes(v.rights[a.id]?.label ?? "")).length})` : ""}
              {k === "changes" && v.revisions.length > 1 ? ` (${v.revisions.length - 1})` : ""}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 pb-1 text-[13px] text-ink-3">
          Signing as
          <input
            className={clsx(inputCls, "w-40 py-1 text-sm")}
            placeholder="Your name"
            suppressHydrationWarning
            value={editor}
            onChange={(e) => {
              setEditor(e.target.value);
              try {
                localStorage.setItem("sd_editor_name", e.target.value);
              } catch {}
            }}
          />
        </label>
      </div>

      {toast ? (
        <div role={toast.tone === "err" ? "alert" : "status"} className={clsx("mt-3 flex items-start justify-between gap-3 rounded-md px-3 py-2 text-sm", toast.tone === "err" ? "bg-red-bg text-red-fg" : "bg-green-bg text-green-fg")}>
          <span>{toast.text}</span>
          <button onClick={() => setToast(null)} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
            ✕
          </button>
        </div>
      ) : null}

      <div className="mt-4" role="tabpanel">
        {tab === "shots" ? <ShotList v={v} act={act} editor={editorName} t={t} goContributors={() => setTab("contributors")} /> : null}
        {tab === "rejected" ? <RejectedPanel v={v} /> : null}
        {tab === "changes" ? <ChangesPanel v={v} act={act} editor={editorName} /> : null}
        {tab === "contributors" ? <ContributorPanel v={v} act={act} /> : null}
        {tab === "editions" ? <EditionsPanel v={v} act={act} editor={editorName} t={t} /> : null}
        {tab === "export" ? <ExportPanel v={v} act={act} /> : null}
      </div>
      <p className="mt-8 text-[12px] text-ink-3">{v.disclaimer}</p>
    </div>
  );
}

function IncidentHeader({ v, act }: { v: V; act: Act }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [sub, setSub] = useState("");
  const [reason, setReason] = useState("");
  const [loc, setLoc] = useState({ name: "", timezone: "", country: "" });
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      {v.incidents.map((inc) => {
        const tax = v.taxonomy.filter((x) => x.incidentId === inc.id);
        return (
          <Card key={inc.id} className="p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {tax.map((x) => (
                <Badge key={x.id} tone={x.role === "primary" ? "ink" : "grey"} title={`${x.reason} (${x.source})`}>
                  {x.sectionLabel} › {x.subsectionLabel}
                  {x.source === "editor" ? " ✎" : ""}
                </Badge>
              ))}
              <button className="text-[12.5px] text-accent hover:underline" onClick={() => setEditing(editing === inc.id ? null : inc.id)}>
                Correct
              </button>
            </div>
            <p className="mt-2 font-medium">{inc.label}</p>
            <dl className="mt-2 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-[13px]">
              <dt className="text-ink-3">Where</dt>
              <dd>
                {inc.location.name ?? <i>not established</i>}
                {inc.location.country ? `, ${inc.location.country}` : ""}
                {inc.location.localNames.length ? <span className="text-ink-3"> · {inc.location.localNames.slice(0, 3).join(" · ")}</span> : null}
                {inc.location.ambiguous ? (
                  <span className="mt-1 block rounded bg-yellow-bg px-2 py-1 text-yellow-fg">Ambiguous place: {inc.location.ambiguityNote ?? "confirm the place"}. Time words are not resolved until this is confirmed.</span>
                ) : null}
              </dd>
              <dt className="text-ink-3">When (local)</dt>
              <dd>
                {describeTime(inc.eventTime)}
                {inc.location.timezone ? <span className="text-ink-3"> · {inc.location.timezone}</span> : <span className="text-yellow-fg"> · time zone unknown</span>}
                <span className="block text-[12px] text-ink-3">{inc.eventTime.basis}</span>
              </dd>
              <dt className="text-ink-3">Search in</dt>
              <dd>{inc.sourceLanguages.map((l) => languageLabel(l)).join(", ")}</dd>
              <dt className="text-ink-3">Reach · stage</dt>
              <dd>
                {inc.reach}
                {inc.reachNote ? <span className="text-ink-3"> ({inc.reachNote})</span> : null} · {inc.stage} · priority {inc.priority}
                {inc.priorityReason ? <span className="text-ink-3"> ({inc.priorityReason})</span> : null}
              </dd>
              <dt className="text-ink-3">As of</dt>
              <dd>{new Date(inc.asOf).toLocaleString()}</dd>
            </dl>
            {editing === inc.id ? (
              <div className="mt-3 space-y-3 border-t border-rule pt-3">
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const s = TAXONOMY.find((x) => x.subsections.some((y) => y.id === sub));
                    if (!s) return;
                    if (await act(() => api(`/api/stories/${v.story.id}/incident`, { json: { incidentId: inc.id, taxonomy: { sectionId: s.id, subsectionId: sub, reason } } }), "Classification corrected and logged."))
                      setEditing(null);
                  }}
                >
                  <select aria-label="Subsection" className={clsx(inputCls, "w-auto py-1.5 text-sm")} value={sub} onChange={(e) => setSub(e.target.value)}>
                    <option value="">Choose desk › subsection</option>
                    {TAXONOMY.map((s) => (
                      <optgroup key={s.id} label={s.label}>
                        {s.subsections.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <input aria-label="Reason" className={clsx(inputCls, "w-48 py-1.5 text-sm")} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
                  <Button variant="secondary" className="min-h-9" disabled={!sub || reason.length < 3}>
                    Save classification
                  </Button>
                </form>
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (await act(() => api(`/api/stories/${v.story.id}/incident`, { json: { incidentId: inc.id, location: { name: loc.name, timezone: loc.timezone || null, country: loc.country || null } } }), "Location confirmed; time words re-resolved.")) setEditing(null);
                  }}
                >
                  <input aria-label="Place" className={clsx(inputCls, "w-48 py-1.5 text-sm")} placeholder="Place" value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} />
                  <input aria-label="Country" className={clsx(inputCls, "w-32 py-1.5 text-sm")} placeholder="Country" value={loc.country} onChange={(e) => setLoc({ ...loc, country: e.target.value })} />
                  <input aria-label="IANA time zone" className={clsx(inputCls, "w-44 py-1.5 text-sm")} placeholder="Time zone, e.g. Asia/Kolkata" value={loc.timezone} onChange={(e) => setLoc({ ...loc, timezone: e.target.value })} />
                  <Button variant="secondary" className="min-h-9" disabled={loc.name.length < 2}>
                    Confirm place
                  </Button>
                </form>
              </div>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}

const STATE_TONE: Record<string, "green" | "blue" | "yellow" | "red" | "grey"> = {
  ok: "green",
  cache: "blue",
  fixture: "yellow",
  "zero-results": "grey",
  running: "blue",
  error: "red",
  timeout: "red",
  unavailable: "red",
  "not-configured": "grey",
  "budget-exhausted": "yellow",
};

function SearchStatus({ v, act }: { v: V; act: Act }) {
  const run = v.runs[v.runs.length - 1];
  const [open, setOpen] = useState(false);
  if (!run)
    return (
      <Card className="mt-3 flex items-center justify-between p-3 text-sm">
        No search has run yet.
        {v.story.mode === "live" ? <Button onClick={() => act(() => api(`/api/stories/${v.story.id}/search`, { method: "POST" }), "Search started.")}>Search now</Button> : null}
      </Card>
    );
  const tone = run.state === "completed" ? "green" : run.state === "running" ? "blue" : run.state === "failed" ? "red" : "yellow";
  return (
    <Card className="mt-3 p-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Badge tone={tone}>{run.state === "running" ? "Searching…" : run.state}</Badge>
        <span className="min-w-0 flex-1 text-ink-2">{run.state === "running" ? run.stage : run.summary}</span>
        <span className="text-[12.5px] text-ink-3">
          {run.counts.candidates} found · {run.counts.cleared} cleared · {run.counts.review} review · {run.counts.rejected} rejected · {run.counts.linkOnly} link-only
        </span>
        <button className="text-[12.5px] text-accent hover:underline" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Hide" : "Show"} providers ({run.providers.length})
        </button>
        {v.story.mode === "live" && run.state !== "running" ? (
          <Button variant="secondary" className="min-h-8 px-3" onClick={() => act(() => api(`/api/stories/${v.story.id}/search`, { method: "POST" }), "Search started.")}>
            Search again
          </Button>
        ) : null}
      </div>
      {open ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="text-ink-3">
              <tr>
                <th className="py-1 pr-3 font-medium">Provider</th>
                <th className="pr-3 font-medium">Lane</th>
                <th className="pr-3 font-medium">Query</th>
                <th className="pr-3 font-medium">Language</th>
                <th className="pr-3 font-medium">State</th>
                <th className="pr-3 font-medium">Results</th>
                <th className="font-medium">Time</th>
              </tr>
            </thead>
            <tbody>
              {run.providers.map((p, i) => (
                <tr key={i} className="border-t border-rule align-top">
                  <td className="py-1 pr-3">{p.provider}</td>
                  <td className="pr-3">{p.lane}</td>
                  <td className="max-w-xs pr-3 break-words">{p.query}</td>
                  <td className="pr-3">{p.language}</td>
                  <td className="pr-3">
                    <Badge tone={STATE_TONE[p.state] ?? "grey"}>{p.state}</Badge>
                    {p.error ? <span className="block text-red-fg">{p.error}</span> : null}
                  </td>
                  <td className="pr-3">{p.resultCount}</td>
                  <td>{p.elapsedMs != null ? `${(p.elapsedMs / 1000).toFixed(1)} s` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[12px] text-ink-3">“zero-results” means the provider answered and found nothing. “error”, “timeout” and “unavailable” mean we could not search — not that nothing exists.</p>
        </div>
      ) : null}
    </Card>
  );
}
