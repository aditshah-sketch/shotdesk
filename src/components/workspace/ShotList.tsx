"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import type { Asset, PairingDecision, RightsDecision } from "@/lib/domain/types";
import { labelSurvivesCrop } from "@/lib/domain/export";
import { describeTime } from "@/lib/domain/time";
import { api, type T } from "@/lib/client/t";
import { Badge, Button, Card, DIM_TONE, inputCls, RIGHTS_ICON, RIGHTS_TONE, VERDICT_TONE } from "../ui";
import type { Act, V } from "./Workspace";

type P = V["pairings"][number];
const DIMS = ["subject", "location", "event", "date", "action", "attribution", "clarity", "role"] as const;

export function RightsBadge({ r, t }: { r: RightsDecision | undefined; t?: T }) {
  if (!r) return <Badge tone="grey">no decision</Badge>;
  return (
    <Badge tone={RIGHTS_TONE[r.label]} title={r.reason}>
      {RIGHTS_ICON[r.label]} {t ? t(`rights.${r.label}`) : r.label}
      {r.code === "scoped-permission" ? " · this story only" : ""}
    </Badge>
  );
}

export function Thumb({ a, r, label, aspect = "16:9", anchor = "frame-bottom-left", className }: { a: Asset; r: RightsDecision | undefined; label?: string | null; aspect?: string; anchor?: string; className?: string }) {
  const viewable = a.previewUrl && r && ["green", "blue", "yellow"].includes(r.label);
  return (
    <div className={clsx("relative overflow-hidden rounded-md bg-grey-bg", aspect === "9:16" ? "aspect-[9/16]" : aspect === "1:1" ? "aspect-square" : "aspect-video", className)}>
      {viewable ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={a.previewUrl!} alt={a.visibleContent ?? a.description ?? a.title} className={clsx("h-full w-full", aspect === "16:9" ? "object-cover" : "object-cover object-center")} referrerPolicy="no-referrer" loading="lazy" />
      ) : (
        <div className="flex h-full items-center justify-center p-2 text-center text-[11.5px] text-ink-3">{a.flags.noPreviewReason ?? (r?.label === "link-only" ? "Social post — link only" : "No preview until rights clear")}</div>
      )}
      {label && viewable ? (
        <span className={clsx("absolute bottom-[6%] rounded bg-black/75 px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-white", anchor === "safe-center" ? "left-1/2 -translate-x-1/2" : "left-[4%]")}>{label}</span>
      ) : null}
    </div>
  );
}

export function ShotList({ v, act, editor, t, goContributors }: { v: V; act: Act; editor: string; t: T; goContributors: () => void }) {
  const [sel, setSel] = useState<string | null>(v.revision.sentences[0]?.id ?? null);
  const [word, setWord] = useState<string | null>(null);
  const assets = useMemo(() => new Map(v.assets.map((a) => [a.id, a])), [v.assets]);
  const choices = useMemo(() => new Map(v.choices.map((c) => [c.sentenceId, c])), [v.choices]);
  const live = v.pairings.filter((p) => !p.stale);
  const activeApproval = (pairingId: string | null) => v.approvals.find((a) => a.pairingId === pairingId && a.status === "active") ?? null;
  const selected = v.revision.sentences.find((s) => s.id === sel) ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
      <ol className="space-y-2" aria-label="Script lines">
        {v.revision.sentences.map((s, i) => {
          const c = choices.get(s.id);
          const p = live.find((x) => x.id === c?.pairingId) ?? null;
          const a = c?.assetId ? assets.get(c.assetId) : undefined;
          const r = a ? v.rights[a.id] : undefined;
          const appr = activeApproval(p?.id ?? null);
          const staleCount = v.pairings.filter((x) => x.sentenceId === s.id && x.stale).length;
          return (
            <li key={s.id}>
              <Card className={clsx("flex gap-3 p-3 transition-colors", sel === s.id ? "border-ink ring-1 ring-ink" : "hover:border-rule-2")}>
                <span className="mt-0.5 w-6 shrink-0 text-right font-mono text-[13px] text-ink-3">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] leading-relaxed" lang={v.story.scriptLanguage}>
                    <SentenceWithWords text={s.text} words={p?.requiredWords ?? []} active={sel === s.id ? word : null} onWord={(w) => (setSel(s.id), setWord(w))} />
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px]">
                    {a ? (
                      <>
                        <RightsBadge r={r} t={t} />
                        {p ? <Badge tone={VERDICT_TONE[p.verdict]}>{p.verdict}</Badge> : <Badge tone="red">pairing out of date</Badge>}
                        {p?.requiredLabel ? <Badge tone="ink">on-screen: {p.requiredLabel}</Badge> : null}
                        {appr ? <Badge tone="green">✓ approved by {appr.approvedBy}</Badge> : <Badge tone="grey">not approved</Badge>}
                        {c?.chosenBy === "editor" ? <Badge tone="grey">editor&apos;s pick</Badge> : null}
                      </>
                    ) : (
                      <>
                        <Badge tone="grey">No cleared visual — honest gap</Badge>
                        <button className="text-accent hover:underline" onClick={goContributors}>
                          Ask someone who was there →
                        </button>
                      </>
                    )}
                    {staleCount ? <Badge tone="yellow">{staleCount} earlier decision(s) invalidated by edits</Badge> : null}
                  </div>
                  <button className="mt-2 text-[13px] font-medium text-accent hover:underline" onClick={() => (setSel(s.id), setWord(null))} aria-expanded={sel === s.id}>
                    Challenge this shot
                  </button>
                </div>
                <button className="w-36 shrink-0" onClick={() => (setSel(s.id), setWord(null))} aria-label={`Inspect the visual for line ${i + 1}`}>
                  {a ? <Thumb a={a} r={r} label={p?.requiredLabel} anchor={c?.labelAnchor} /> : <div className="flex aspect-video items-center justify-center rounded-md border border-dashed border-rule-2 text-[11.5px] text-ink-3">No visual</div>}
                </button>
              </Card>
            </li>
          );
        })}
      </ol>
      <div className="lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto">
        {selected ? <Drawer key={selected.id} v={v} sentenceId={selected.id} word={word} setWord={setWord} act={act} editor={editor} t={t} assets={assets} /> : null}
      </div>
    </div>
  );
}

function SentenceWithWords({ text, words, active, onWord }: { text: string; words: PairingDecision["requiredWords"]; active: string | null; onWord: (w: string) => void }) {
  // Make every evidence-demanding word (time, place, count, action, attribution) clickable.
  const parts: Array<{ s: string; w?: PairingDecision["requiredWords"][number] }> = [];
  let rest = text;
  const sorted = [...words].filter((w) => w.text && text.includes(w.text)).sort((a, b) => text.indexOf(a.text) - text.indexOf(b.text));
  let used = 0;
  for (const w of sorted) {
    const i = rest.indexOf(w.text);
    if (i < 0) continue;
    if (i > 0) parts.push({ s: rest.slice(0, i) });
    parts.push({ s: w.text, w });
    rest = rest.slice(i + w.text.length);
    used++;
  }
  parts.push({ s: rest });
  if (!used) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.w ? (
          <button
            key={i}
            onClick={() => onWord(p.w!.text)}
            className={clsx(
              "rounded px-0.5 underline decoration-2 underline-offset-4",
              p.w.state === "supported" ? "decoration-green-fg" : p.w.state === "contradicted" ? "decoration-red-fg" : p.w.state === "not-required" ? "decoration-ink-3/40" : "decoration-yellow-fg",
              active === p.w.text && "bg-yellow-bg",
            )}
            title={`${p.w.needs}: ${p.w.state}`}
          >
            {p.s}
          </button>
        ) : (
          <span key={i}>{p.s}</span>
        ),
      )}
    </>
  );
}

function Drawer({ v, sentenceId, word, setWord, act, editor, t, assets }: { v: V; sentenceId: string; word: string | null; setWord: (w: string | null) => void; act: Act; editor: string; t: T; assets: Map<string, Asset> }) {
  const choice = v.choices.find((c) => c.sentenceId === sentenceId);
  const options = v.pairings.filter((p) => p.sentenceId === sentenceId && !p.stale);
  const stale = v.pairings.filter((p) => p.sentenceId === sentenceId && p.stale);
  const [focus, setFocus] = useState<string | null>(choice?.pairingId ?? options[0]?.id ?? null);
  const p = options.find((x) => x.id === focus) ?? null;
  const a = p ? assets.get(p.assetId) : undefined;
  const r = a ? v.rights[a.id] : undefined;
  const appr = v.approvals.find((x) => x.pairingId === p?.id && x.status === "active");
  const [rationale, setRationale] = useState("");
  const isChosen = choice?.assetId === p?.assetId;
  const needsRationale = r?.label === "yellow" || p?.verdict === "review";
  const w = p?.requiredWords.find((x) => x.text === word);
  const sentence = v.revision.sentences.find((s) => s.id === sentenceId)!;
  const ev = a ? v.evidence.filter((e) => a.evidenceIds.includes(e.id) || e.sourceFamily === a.sourceFamily) : [];

  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">Challenge this shot</h2>
      <p className="mt-1 text-[13px] text-ink-2" lang={v.story.scriptLanguage}>
        “{sentence.text}”
      </p>
      {!options.length ? (
        <div className="mt-3 rounded-md bg-paper p-3 text-sm text-ink-2">
          No candidate visual passed the rights screen for this line. An empty slot is the correct result when nothing real and cleared exists — we never fill it with an invented or mislabelled picture.
          {stale.length ? <p className="mt-2 text-[12.5px] text-yellow-fg">{stale.length} earlier decision(s) for this line were invalidated when the script changed.</p> : null}
        </div>
      ) : null}
      {options.length > 1 ? (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="listbox" aria-label="Candidates for this line">
          {options.map((o) => {
            const oa = assets.get(o.assetId);
            if (!oa) return null;
            return (
              <button key={o.id} role="option" aria-selected={o.id === focus} onClick={() => setFocus(o.id)} className={clsx("w-24 shrink-0 rounded-md border-2 p-0.5", o.id === focus ? "border-ink" : "border-transparent")}>
                <Thumb a={oa} r={v.rights[oa.id]} />
                <span className="mt-0.5 block truncate text-[11px] text-ink-3">
                  {o.verdict} · {v.rights[oa.id]?.label}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      {p && a ? (
        <div className="mt-3 space-y-4">
          <Thumb a={a} r={r} label={p.requiredLabel} aspect={choice && isChosen ? choice.aspect : "16:9"} anchor={choice?.labelAnchor} />
          <div className="flex flex-wrap gap-1.5">
            <RightsBadge r={r} t={t} />
            <Badge tone={VERDICT_TONE[p.verdict]}>{p.verdict}</Badge>
            <Badge tone="grey">{p.role === "context" ? "context / file shot" : "incident shot"}</Badge>
            <Badge tone="grey">{a.provider}</Badge>
            {a.mode === "fixture" ? <Badge tone="yellow">FIXTURE</Badge> : null}
          </div>

          {w ? (
            <div className="rounded-md border border-yellow-fg/30 bg-yellow-bg/60 p-3 text-[13px]">
              <p className="font-semibold">
                “{w.text}” needs evidence of {w.needs}: <span className={w.state === "contradicted" ? "text-red-fg" : w.state === "supported" ? "text-green-fg" : ""}>{t(`dim.${w.state}`)}</span>
              </p>
              <p className="mt-1">{w.note}</p>
              <button className="mt-1 text-[12px] text-ink-3 underline" onClick={() => setWord(null)}>
                Clear
              </button>
            </div>
          ) : p.requiredWords.length ? (
            <p className="text-[12.5px] text-ink-3">Tap an underlined word in the line to see exactly what evidence it needs from this picture.</p>
          ) : null}

          <section>
            <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-3">Does the picture support the words?</h3>
            <table className="mt-1 w-full text-[13px]">
              <tbody>
                {DIMS.map((d) => (
                  <tr key={d} className="border-t border-rule align-top">
                    <th scope="row" className="w-24 py-1.5 pr-2 text-left font-medium capitalize">
                      {d}
                    </th>
                    <td className="w-28 py-1.5 pr-2">
                      <Badge tone={DIM_TONE[p.dims[d].state]}>{t(`dim.${p.dims[d].state}`)}</Badge>
                    </td>
                    <td className="py-1.5 text-ink-2">{p.dims[d].note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="rounded-md bg-paper p-3 text-[13px]">
            <h3 className="font-semibold">What a viewer would assume with the sound off</h3>
            <p className="mt-1 text-ink-2">{p.silentViewing}</p>
            {p.reasons.length ? (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-ink-2">
                {p.reasons.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="text-[13px]">
            <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-3">Provenance and rights</h3>
            <dl className="mt-1 grid grid-cols-[7.5rem_1fr] gap-x-2 gap-y-1">
              <dt className="text-ink-3">Source</dt>
              <dd className="break-words">
                <a className="text-accent underline" href={a.sourceUrl} target="_blank" rel="noreferrer noopener">
                  {a.title}
                </a>
              </dd>
              <dt className="text-ink-3">Creator</dt>
              <dd>{a.creator ?? "not stated"}</dd>
              <dt className="text-ink-3">Rights holder</dt>
              <dd>{a.rightsHolder ?? "not established"}</dd>
              <dt className="text-ink-3">Licence</dt>
              <dd>
                {a.license.name ?? "none stated"}
                {a.license.url ? (
                  <>
                    {" "}
                    <a className="text-accent underline" href={a.license.url} target="_blank" rel="noreferrer noopener">
                      terms
                    </a>
                  </>
                ) : null}
              </dd>
              <dt className="text-ink-3">Taken</dt>
              <dd>{describeTime(a.captureAt)}</dd>
              <dt className="text-ink-3">Posted</dt>
              <dd>{describeTime(a.postedAt)}</dd>
              {a.earliestSeen ? (
                <>
                  <dt className="text-ink-3">Earliest seen</dt>
                  <dd>
                    {describeTime(a.earliestSeen.time)} — {a.earliestSeen.note}{" "}
                    <a className="text-accent underline" href={a.earliestSeen.url} target="_blank" rel="noreferrer noopener">
                      link
                    </a>
                  </dd>
                </>
              ) : null}
              <dt className="text-ink-3">Rights reason</dt>
              <dd>{r?.reason}</dd>
              {r?.conditions.length ? (
                <>
                  <dt className="text-ink-3">Conditions</dt>
                  <dd>{r.conditions.join(" · ")}</dd>
                </>
              ) : null}
              <dt className="text-ink-3">Credit</dt>
              <dd className="font-mono text-[12px]">{r?.credit ?? "—"}</dd>
            </dl>
            {ev.length ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-[12.5px] text-accent">Source evidence ({ev.length})</summary>
                <ul className="mt-1 space-y-1">
                  {ev.map((e) => (
                    <li key={e.id} className="text-[12.5px]">
                      <a className="underline" href={e.url} target="_blank" rel="noreferrer noopener">
                        {e.publisher}: {e.title}
                      </a>{" "}
                      <span className="text-ink-3">· {describeTime(e.publishedAt)} · family {e.sourceFamily}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>

          <section className="space-y-2 border-t border-rule pt-3 text-[13px]">
            <p>
              <span className="text-ink-3">Caption:</span> {p.caption}
            </p>
            {p.narrowerCaption ? (
              <p className="rounded bg-blue-bg p-2 text-blue-fg">
                Narrower wording that this picture <i>can</i> support: “{p.narrowerCaption}”
              </p>
            ) : null}
            {isChosen && choice ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-ink-3">
                  Crop{" "}
                  <select
                    className="rounded border border-rule-2 bg-surface px-1.5 py-1"
                    value={choice.aspect}
                    onChange={(e) => act(() => api(`/api/stories/${v.story.id}/choose`, { json: { sentenceId, aspect: e.target.value } }))}
                  >
                    <option value="16:9">16:9 (landscape)</option>
                    <option value="9:16">9:16 (vertical)</option>
                    <option value="1:1">1:1 (square)</option>
                  </select>
                </label>
                <label className="text-ink-3">
                  Label position{" "}
                  <select
                    className="rounded border border-rule-2 bg-surface px-1.5 py-1"
                    value={choice.labelAnchor}
                    onChange={(e) => act(() => api(`/api/stories/${v.story.id}/choose`, { json: { sentenceId, labelAnchor: e.target.value } }))}
                  >
                    <option value="frame-bottom-left">bottom-left</option>
                    <option value="safe-center">safe centre</option>
                  </select>
                </label>
                {p.requiredLabel && !labelSurvivesCrop(choice.aspect, choice.labelAnchor) ? (
                  <p role="alert" className="w-full rounded bg-red-bg p-2 text-red-fg">
                    This crop cuts off the required “{p.requiredLabel}” label. Export will be blocked until you move the label to the safe centre or change the crop.
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="flex flex-col gap-2 border-t border-rule pt-3">
            {!isChosen ? (
              <Button variant="secondary" onClick={() => act(() => api(`/api/stories/${v.story.id}/choose`, { json: { sentenceId, assetId: a.id } }), "Shot chosen for this line.")}>
                Use this shot for the line
              </Button>
            ) : null}
            {appr ? (
              <div className="flex items-center justify-between gap-2 rounded-md bg-green-bg px-3 py-2 text-[13px] text-green-fg">
                <span>
                  Approved by {appr.approvedBy} at {new Date(appr.approvedAt).toLocaleTimeString()}
                  {appr.rationale ? ` — “${appr.rationale}”` : ""}
                </span>
                <button className="underline" onClick={() => act(() => api(`/api/stories/${v.story.id}/approve`, { json: { revokeApprovalId: appr.id, editorName: editor } }), "Approval withdrawn.")}>
                  Withdraw
                </button>
              </div>
            ) : p.verdict === "ineligible" || !r || ["excluded", "hold", "link-only"].includes(r.label) ? (
              <p className="rounded-md bg-red-bg px-3 py-2 text-[13px] text-red-fg">Cannot be approved: {p.verdict === "ineligible" ? "the picture contradicts the line." : r?.reason}</p>
            ) : (
              <form
                className="space-y-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!isChosen) await api(`/api/stories/${v.story.id}/choose`, { json: { sentenceId, assetId: a.id } });
                  if (await act(() => api(`/api/stories/${v.story.id}/approve`, { json: { pairingId: p.id, rationale: rationale || null, clientRevisionId: v.revision.id, editorName: editor } }), "Approved for this revision.")) setRationale("");
                }}
              >
                {needsRationale ? (
                  <textarea className={clsx(inputCls, "text-sm")} rows={2} required placeholder={r?.label === "yellow" ? "Why is this use justified? (required; recorded with your name)" : "Why is this pairing acceptable despite open questions? (required)"} value={rationale} onChange={(e) => setRationale(e.target.value)} />
                ) : null}
                <Button type="submit" disabled={needsRationale && rationale.trim().length < 10}>
                  Approve pairing for revision {v.revision.no}
                </Button>
              </form>
            )}
          </section>
        </div>
      ) : null}
    </Card>
  );
}
