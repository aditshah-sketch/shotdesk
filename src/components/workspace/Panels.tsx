"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { api, type T } from "@/lib/client/t";
import { languageLabel, resolveTag } from "@/lib/domain/languages";
import type { ExportResult } from "@/lib/server/services/export";
import type { EditionView } from "@/lib/server/services/editions";
import type { RevisionResult } from "@/lib/server/services/story";
import { Badge, Button, Card, Field, inputCls, SectionTitle } from "../ui";
import { RightsBadge, Thumb } from "./ShotList";
import type { Act, V } from "./Workspace";
import { LanguagePicker } from "../LanguagePicker";

// ── Rejected & link-only ────────────────────────────────────────────────
export function RejectedPanel({ v }: { v: V }) {
  const groups = [
    ["link-only", "Social posts — credited text links only (no media, no embeds, no thumbnails)"],
    ["excluded", "Rejected"],
    ["hold", "On hold — terms unclear"],
  ] as const;
  return (
    <div className="space-y-6">
      {groups.map(([label, title]) => {
        const items = v.assets.filter((a) => v.rights[a.id]?.label === label);
        return (
          <section key={label}>
            <SectionTitle>
              {title} ({items.length})
            </SectionTitle>
            {!items.length ? <p className="mt-2 text-sm text-ink-3">None.</p> : null}
            <ul className="mt-2 divide-y divide-rule rounded-lg border border-rule bg-surface">
              {items.map((a) => {
                const r = v.rights[a.id];
                return (
                  <li key={a.id} className="flex flex-wrap items-start gap-3 p-3 text-[13px]">
                    <div className="min-w-0 flex-1">
                      <a href={a.sourceUrl} target="_blank" rel="noreferrer noopener nofollow" className="font-medium text-accent underline">
                        {label === "link-only" ? `${a.creator ?? "Post"} on ${a.flags.socialPlatform ?? a.publisher ?? "social media"}` : a.title}
                      </a>
                      <span className="ml-2 text-ink-3">{a.provider}{a.mode === "fixture" ? " · FIXTURE" : ""}</span>
                      <p className="mt-0.5 text-ink-2">{r.reason}</p>
                      {r.resolveBy ? <p className="text-ink-3">To resolve: {r.resolveBy}</p> : null}
                    </div>
                    <RightsBadge r={r} />
                    <Badge tone="grey">{r.code}</Badge>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

// ── What changed? ───────────────────────────────────────────────────────
export function ChangesPanel({ v, act, editor }: { v: V; act: Act; editor: string }) {
  const [text, setText] = useState(v.revision.text);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<RevisionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const sentenceText = (id: string) => v.revisions.flatMap((r) => r.changes ?? []).find((c) => c.sentenceId === id)?.after ?? v.revision.sentences.find((s) => s.id === id)?.text ?? id;
  const assetTitle = (id: string) => v.assets.find((a) => a.id === id)?.title ?? id;
  const invalidated = v.approvals.filter((a) => a.status === "invalidated" && a.invalidatedReason && !a.invalidatedReason.startsWith("Revoked"));
  const staleEditions = v.editions.filter((e) => e.status === "stale");
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-4">
        <SectionTitle>Edit the script</SectionTitle>
        <p className="mt-1 text-[13px] text-ink-3">Change a time, a place, a number or a qualifier. ShotDesk keeps the picture choices but re-checks every line whose meaning changed, and withdraws approvals that no longer hold.</p>
        <textarea aria-label="Script" className={clsx(inputCls, "mt-3")} rows={10} value={text} onChange={(e) => setText(e.target.value)} lang={v.story.scriptLanguage} />
        <input aria-label="Revision note" className={clsx(inputCls, "mt-2 text-sm")} placeholder="Note (optional), e.g. police corrected the time" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button
          className="mt-3"
          disabled={busy || text.trim() === v.revision.text.trim()}
          onClick={async () => {
            setBusy(true);
            let r: RevisionResult | null = null;
            await act(async () => {
              r = await api<RevisionResult>(`/api/stories/${v.story.id}/revise`, { json: { text, baseRevisionId: v.revision.id, note: note || null } });
            }, `Saved as revision ${v.revision.no + 1} by ${editor}.`);
            setResult(r);
            setBusy(false);
          }}
        >
          {busy ? "Re-checking…" : "Save revision and re-check"}
        </Button>
        {result ? (
          <div className="mt-4 space-y-2 text-[13px]" role="status">
            <p className="font-semibold">What this edit changed</p>
            {result.effects.length === 0 ? <p className="text-ink-3">No picture decision depended on the changed words.</p> : null}
            <ul className="space-y-1.5">
              {result.effects.map((e, i) => (
                <li key={i} className="rounded bg-paper p-2">
                  <span className="text-ink-3">“{sentenceText(e.sentenceId).slice(0, 90)}”</span> · {assetTitle(e.assetId)}: <b>{e.before ?? "—"}</b> → <b>{e.after ?? "removed"}</b>
                  {e.approvalInvalidated ? <Badge tone="yellow">approval withdrawn</Badge> : null}
                  {e.reasons.length ? <span className="block text-ink-2">{e.reasons[0]}</span> : null}
                </li>
              ))}
            </ul>
            {result.staleTranslations ? <p className="text-yellow-fg">{result.staleTranslations} translated item(s) marked out of date. Affected editions must be regenerated and re-reviewed before their subtitles can export.</p> : null}
          </div>
        ) : null}
      </Card>
      <div className="space-y-4">
        <Card className="p-4">
          <SectionTitle>Revision history</SectionTitle>
          <ol className="mt-2 space-y-4">
            {[...v.revisions].reverse().map((r) => (
              <li key={r.id} className="text-[13px]">
                <p className="font-medium">
                  Revision {r.no} · {r.author} · {new Date(r.createdAt).toLocaleString()}
                  {r.note ? <span className="font-normal text-ink-3"> — {r.note}</span> : null}
                </p>
                {r.changes?.filter((c) => c.kind !== "unchanged").map((c) => (
                  <div key={c.sentenceId + c.kind} className="mt-1.5 rounded border border-rule p-2" lang={v.story.scriptLanguage}>
                    <Badge tone={c.kind === "removed" ? "red" : c.kind === "added" ? "green" : "yellow"}>{c.kind}</Badge>{" "}
                    {c.diff.length ? c.diff.map((d, i) => <span key={i} className={d.op === "add" ? "ins" : d.op === "del" ? "del" : ""}>{d.text}</span>) : (c.after ?? c.before)}
                    {c.note ? <span className="block text-[12px] text-ink-3">{c.note}</span> : null}
                  </div>
                ))}
                {r.no === 1 ? <p className="text-ink-3">Original script.</p> : null}
              </li>
            ))}
          </ol>
        </Card>
        <Card className="p-4 text-[13px]">
          <SectionTitle>Withdrawn by edits</SectionTitle>
          {!invalidated.length && !staleEditions.length ? <p className="mt-2 text-ink-3">Nothing has been invalidated.</p> : null}
          <ul className="mt-2 space-y-1">
            {invalidated.map((a) => (
              <li key={a.id}>
                Approval by {a.approvedBy} for “{assetTitle(a.assetId)}” — {a.invalidatedReason}
              </li>
            ))}
            {staleEditions.map((e) => (
              <li key={e.id}>{languageLabel(e.tag)} edition is out of date.</li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

// ── Missing shots: contributor assignments ──────────────────────────────
export function ContributorPanel({ v, act }: { v: V; act: Act }) {
  const gaps = v.revision.sentences.filter((s) => !v.choices.find((c) => c.sentenceId === s.id)?.assetId);
  const [sentenceId, setSentenceId] = useState(gaps[0]?.id ?? v.revision.sentences[0]?.id ?? "");
  const [form, setForm] = useState({ gap: "", proposedUse: "One still image shown with this sentence in the story video, credited as you choose.", channels: ["website", "broadcast"], creditSuggestion: "", contributorName: "", contributorLanguage: "hi", demo: v.story.mode === "fixture" });
  const [link, setLink] = useState<{ assignmentId: string; url: string; expiresAt: string } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="space-y-3 p-4">
        <SectionTitle>Ask someone who was there</SectionTitle>
        <p className="text-[13px] text-ink-3">
          Prepares a private, single-use link that you copy and send yourself. ShotDesk never contacts anyone. Lines without a cleared visual: {gaps.length}.
        </p>
        <Field label="Line that needs a picture" htmlFor="asg-s">
          <select id="asg-s" className={inputCls} value={sentenceId} onChange={(e) => setSentenceId(e.target.value)}>
            {v.revision.sentences.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}. {s.text.slice(0, 90)}
                {gaps.some((g) => g.id === s.id) ? " (gap)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What is missing" htmlFor="asg-gap">
          <input id="asg-gap" className={inputCls} value={form.gap} onChange={(e) => setForm({ ...form, gap: e.target.value })} placeholder="e.g. a photo of the closed station entrance taken today" />
        </Field>
        <Field label="Exactly how it would be used" htmlFor="asg-use">
          <textarea id="asg-use" rows={2} className={inputCls} value={form.proposedUse} onChange={(e) => setForm({ ...form, proposedUse: e.target.value })} />
        </Field>
        <fieldset>
          <legend className="text-sm font-medium">Channels requested</legend>
          <div className="mt-1 flex flex-wrap gap-3 text-sm">
            {["website", "broadcast", "social-video"].map((c) => (
              <label key={c} className="flex items-center gap-1.5">
                <input type="checkbox" checked={form.channels.includes(c)} onChange={(e) => setForm({ ...form, channels: e.target.checked ? [...form.channels, c] : form.channels.filter((x) => x !== c) })} />
                {c}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Contributor (private)" htmlFor="asg-name">
            <input id="asg-name" className={inputCls} value={form.contributorName} onChange={(e) => setForm({ ...form, contributorName: e.target.value })} />
          </Field>
          <Field label="Suggested credit" htmlFor="asg-credit">
            <input id="asg-credit" className={inputCls} value={form.creditSuggestion} onChange={(e) => setForm({ ...form, creditSuggestion: e.target.value })} />
          </Field>
        </div>
        <LanguagePicker t={(k) => ({ "lang.script": "Writing system", "lang.search": "Search languages", "lang.remembered": "The request page will be shown in this language where available.", "lang.notListed": "Language not listed?", "lang.request": "Request", "lang.requestPlaceholder": "Name", "lang.requested": "Requested", "lang.noMatch": "No match" })[k] ?? k} label="Contributor's language" value={form.contributorLanguage} onChange={(tag) => setForm({ ...form, contributorLanguage: tag })} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.demo} onChange={(e) => setForm({ ...form, demo: e.target.checked })} /> Mark as a labelled demonstration
        </label>
        <Button
          disabled={form.gap.length < 3 || !form.channels.length}
          onClick={() =>
            act(async () => {
              const r = await api<{ assignmentId: string }>(`/api/stories/${v.story.id}/assignments`, { json: { action: "draft", sentenceId, ...form } });
              const l = await api<{ url: string; expiresAt: string }>(`/api/stories/${v.story.id}/assignments`, { json: { action: "link", assignmentId: r.assignmentId, days: 3 } });
              setLink({ assignmentId: r.assignmentId, ...l });
            }, "Private link created.")
          }
        >
          Create private link
        </Button>
        {link ? (
          <div className="rounded-md border border-blue-fg/30 bg-blue-bg p-3 text-[13px] text-blue-fg" role="status">
            <p className="font-semibold">Copy this link now — it is shown only once and stored only as a fingerprint.</p>
            <input readOnly aria-label="Private link" className={clsx(inputCls, "mt-2 font-mono text-[12px]")} value={link.url} onFocus={(e) => e.target.select()} />
            <p className="mt-1">Expires {new Date(link.expiresAt).toLocaleString()}. Single use.</p>
          </div>
        ) : null}
      </Card>
      <div className="space-y-4">
        <Card className="p-4">
          <SectionTitle>Requests and answers ({v.assignments.length})</SectionTitle>
          {!v.assignments.length ? <p className="mt-2 text-sm text-ink-3">No requests yet.</p> : null}
          <ul className="mt-2 space-y-3">
            {v.assignments.map((a) => (
              <li key={a.id} className="rounded-md border border-rule p-3 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={a.status === "accepted" ? "green" : a.status === "responded" ? "yellow" : ["rejected", "withdrawn", "expired", "declined"].includes(a.status) ? "grey" : "blue"}>{a.status}</Badge>
                  {a.demo ? <Badge tone="yellow">DEMO</Badge> : null}
                  <span className="text-ink-3">{a.contributorName || "unnamed"} · {languageLabel(a.contributorLanguage)}</span>
                  {["draft", "link-created"].includes(a.status) ? (
                    <button className="ml-auto text-red-fg underline" onClick={() => act(() => api(`/api/stories/${v.story.id}/assignments`, { json: { action: "withdraw", assignmentId: a.id } }), "Request withdrawn; the link no longer works.")}>
                      Withdraw
                    </button>
                  ) : null}
                </div>
                <p className="mt-1">“{a.sentenceSnapshot}”</p>
                <p className="text-ink-3">Gap: {a.gap}</p>
                {a.response ? (
                  <div className="mt-2 space-y-1 rounded bg-paper p-2">
                    <p>
                      <b>Answer:</b> {a.response.kind}
                      {a.response.scopeDiffers ? <span className="text-yellow-fg"> · the sentence changed after the request was sent</span> : null}
                    </p>
                    {a.response.correction ? <p>Correction: “{a.response.correction}”</p> : null}
                    {a.response.authorship ? <p>Authorship: {a.response.authorship}</p> : null}
                    {a.response.captureDetails ? <p>Capture: {a.response.captureDetails}</p> : null}
                    {a.response.uncertainty ? <p>Unsure about: {a.response.uncertainty}</p> : null}
                    {a.response.thirdParty ? <p>Third parties: {a.response.thirdParty}</p> : null}
                    {a.response.kind === "upload" ? (
                      <p>
                        Permission: {a.response.channels.join(", ")} · {a.response.geography} · until {a.response.expiresAt ?? "no end date"} · edits {a.response.allowEdits ? "allowed" : "not allowed"} · credit “{a.response.credit || "no name"}”
                      </p>
                    ) : null}
                    {a.response.uploadId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/stories/${v.story.id}/uploads/${a.response.uploadId}`} alt="Contributor's private original" className="mt-1 max-h-48 rounded" />
                    ) : null}
                    {a.status === "responded" && a.response.kind === "upload" ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input aria-label="Review note" className={clsx(inputCls, "w-56 py-1 text-sm")} placeholder="Review note" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} />
                        <Button className="min-h-8 px-3" onClick={() => act(() => api(`/api/stories/${v.story.id}/assignments`, { json: { action: "review", assignmentId: a.id, decision: "accepted", note: reviewNote || null } }), "Accepted: added as a scoped-permission visual.")}>
                          Accept
                        </Button>
                        <Button variant="secondary" className="min-h-8 px-3" onClick={() => act(() => api(`/api/stories/${v.story.id}/assignments`, { json: { action: "review", assignmentId: a.id, decision: "rejected", note: reviewNote || null } }), "Rejected.")}>
                          Reject
                        </Button>
                      </div>
                    ) : null}
                    {a.status === "responded" && a.response.kind === "correction-only" ? (
                      <Button variant="secondary" className="mt-1 min-h-8 px-3" onClick={() => act(() => api(`/api/stories/${v.story.id}/assignments`, { json: { action: "review", assignmentId: a.id, decision: "accepted", note: "Correction noted; script to be revised by editor" } }), "Correction acknowledged. Edit the script in “What changed?”.")}>
                        Acknowledge correction
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-4 text-[13px]">
          <SectionTitle>Permission grants ({v.grants.length})</SectionTitle>
          <ul className="mt-2 space-y-2">
            {v.grants.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-2">
                <Badge tone={g.status === "active" ? "blue" : "grey"}>{g.status}</Badge>
                <span>
                  “{g.credit}” · {g.channels.join(", ")} · {g.geography} · until {g.expiresAt ? new Date(g.expiresAt).toLocaleDateString() : "no end date"} · story only
                </span>
                {g.status === "active" ? (
                  <button className="ml-auto text-red-fg underline" onClick={() => act(() => api(`/api/stories/${v.story.id}/assignments`, { json: { action: "withdraw-grant", grantId: g.id, reason: "Withdrawn by contributor request" } }), "Grant withdrawn; the visual is removed from export.")}>
                    Record withdrawal
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

// ── Language editions ───────────────────────────────────────────────────
export function EditionsPanel({ v, act, editor, t }: { v: V; act: Act; editor: string; t: T }) {
  const [tag, setTag] = useState(v.story.defaultReaderTag);
  const [ed, setEd] = useState<EditionView | null>(null);
  const [pack, setPack] = useState<Array<{ id: string; kind: string; text: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [attest, setAttest] = useState("");
  const [human, setHuman] = useState<Record<string, string>>({});
  const [humanMode, setHumanMode] = useState(false);
  const r = resolveTag(tag);
  const load = async () => {
    const x = await api<{ edition: EditionView | null; pack: Array<{ id: string; kind: string; text: string }> }>(`/api/stories/${v.story.id}/editions/${tag}`);
    setEd(x.edition);
    setPack(x.pack);
  };
  useEffect(() => {
    let live = true;
    api<{ edition: EditionView | null; pack: Array<{ id: string; kind: string; text: string }> }>(`/api/stories/${v.story.id}/editions/${tag}`).then((x) => {
      if (!live) return;
      setEd(x.edition);
      setPack(x.pack);
    });
    return () => {
      live = false;
    };
  }, [tag, v.story.id, v.revision.id]);
  const blocking = ed ? ed.items.filter((i) => i.stale || i.checks.some((c) => c.ok === false)).length : 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <LanguagePicker t={t} label="Edition language" value={tag} onChange={setTag} compact />
        <Button
          disabled={loading}
          onClick={async () => {
            setLoading(true);
            await act(async () => {
              await api(`/api/stories/${v.story.id}/editions`, { json: { tag, action: ed && ed.edition.status === "stale" ? "regenerate" : "generate" } });
              await load();
            }, "Edition prepared — machine output is never marked reviewed.");
            setLoading(false);
          }}
        >
          {loading ? "Translating and checking…" : ed ? (ed.edition.status === "stale" ? "Regenerate out-of-date edition" : "Refresh edition") : "Prepare machine draft"}
        </Button>
        <Button variant="secondary" onClick={() => setHumanMode(!humanMode)}>
          {humanMode ? "Close human translation" : "Enter a human translation"}
        </Button>
        <a className="ml-auto text-sm text-accent underline" href={`/read/${v.story.id}?lang=${encodeURIComponent(tag)}`} target="_blank" rel="noreferrer">
          Open as a reader ↗
        </a>
      </div>
      <div className="flex flex-wrap gap-1.5 text-[12.5px]">
        {v.editions.map((e) => (
          <button key={e.id} onClick={() => setTag(e.tag)} className="rounded-full border border-rule-2 px-2.5 py-1 hover:border-ink">
            {languageLabel(e.tag)}: <b>{e.status}</b>
          </button>
        ))}
      </div>
      {humanMode ? (
        <Card className="space-y-3 p-4">
          <SectionTitle>Human translation into {languageLabel(tag)}</SectionTitle>
          <p className="text-[13px] text-ink-3">Each line is linked to the claim it translates. Saved as “human-authored, awaiting review”.</p>
          {pack.map((p) => (
            <div key={p.id} className="grid gap-2 md:grid-cols-2">
              <p className="text-[13px] text-ink-2" lang={v.story.scriptLanguage}>
                <span className="text-ink-3">{p.kind}: </span>
                {p.text}
              </p>
              <textarea aria-label={`Translation of ${p.kind}`} rows={2} lang={r?.script.tag} dir={r?.script.dir} className={clsx(inputCls, "text-sm")} value={human[p.id] ?? ""} onChange={(e) => setHuman({ ...human, [p.id]: e.target.value })} />
            </div>
          ))}
          <Button
            disabled={!Object.values(human).some((x) => x.trim())}
            onClick={() =>
              act(async () => {
                await api(`/api/stories/${v.story.id}/editions/${tag}`, { json: { action: "human", author: editor, texts: human } });
                await load();
                setHumanMode(false);
              }, "Human translation saved; awaiting review.")
            }
          >
            Save human translation
          </Button>
        </Card>
      ) : null}
      {ed ? (
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={ed.edition.status === "reviewed" ? "green" : ed.edition.status === "unavailable" || ed.edition.status === "stale" ? "red" : "yellow"}>{ed.edition.status}</Badge>
            <span className="text-[13px] text-ink-3">{ed.edition.provider ?? "—"}</span>
            {ed.edition.reviewedBy ? <span className="text-[13px] text-green-fg">Reviewed by {ed.edition.reviewedBy}</span> : null}
          </div>
          {ed.edition.unavailableReason ? <p className="mt-2 text-[13px] text-red-fg">{ed.edition.unavailableReason}</p> : null}
          {ed.edition.error ? <p className="mt-2 text-[13px] text-yellow-fg">{ed.edition.error}</p> : null}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="text-left text-ink-3">
                <tr>
                  <th className="py-1 pr-3 font-medium">Source</th>
                  <th className="pr-3 font-medium">{languageLabel(tag)}</th>
                  <th className="font-medium">Checks</th>
                </tr>
              </thead>
              <tbody>
                {ed.items.map((i) => (
                  <ItemRow key={i.id} i={i} tag={tag} dir={r?.script.dir ?? "ltr"} storyId={v.story.id} act={act} editor={editor} srcLang={v.story.scriptLanguage} reload={load} />
                ))}
              </tbody>
            </table>
          </div>
          {ed.edition.status !== "reviewed" && ed.edition.status !== "unavailable" ? (
            <form
              className="mt-4 flex flex-wrap items-end gap-2 border-t border-rule pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await api(`/api/stories/${v.story.id}/editions/${tag}`, { json: { action: "review", reviewer: editor, attestation: attest } });
                  await load();
                }, "Edition marked reviewed by a named fluent reviewer.");
              }}
            >
              <Field label={`Fluent review by ${editor}`} htmlFor="attest" hint="Your name and this statement are recorded. Only a person can mark an edition reviewed.">
                <input id="attest" className={clsx(inputCls, "w-[28rem] max-w-full text-sm")} placeholder={`I read every line in ${languageLabel(tag)} and confirm it matches the source.`} value={attest} onChange={(e) => setAttest(e.target.value)} />
              </Field>
              <Button type="submit" disabled={attest.length < 10 || blocking > 0 || editor === "Editor"}>
                Mark reviewed
              </Button>
              {blocking ? <p className="w-full text-[12.5px] text-red-fg">{blocking} line(s) are out of date or failed a check; fix them first.</p> : null}
              {editor === "Editor" ? <p className="w-full text-[12.5px] text-ink-3">Enter your name in “Signing as” to review.</p> : null}
            </form>
          ) : null}
        </Card>
      ) : (
        <p className="text-sm text-ink-3">No {languageLabel(tag)} edition yet.</p>
      )}
    </div>
  );
}

function ItemRow({ i, tag, dir, storyId, act, editor, srcLang, reload }: { i: EditionView["items"][number]; tag: string; dir: string; storyId: string; act: Act; editor: string; srcLang: string; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState(false);
  const [txt, setTxt] = useState(i.text);
  return (
    <tr className="border-t border-rule align-top">
      <td className="max-w-[18rem] py-2 pr-3 text-ink-2" lang={srcLang}>
        <span className="block text-[11.5px] text-ink-3">{i.kind}</span>
        {i.sourceText}
      </td>
      <td className="max-w-[22rem] py-2 pr-3">
        {edit ? (
          <div className="space-y-1">
            <textarea aria-label="Corrected translation" lang={tag} dir={dir} rows={3} className={clsx(inputCls, "text-sm")} value={txt} onChange={(e) => setTxt(e.target.value)} />
            <Button
              className="min-h-8 px-3"
              onClick={async () => {
                if (await act(() => api(`/api/stories/${storyId}/editions/${tag}`, { json: { action: "edit-item", itemId: i.id, text: txt, editor } }), "Line corrected and re-checked.")) {
                  setEdit(false);
                  await reload();
                }
              }}
            >
              Save
            </Button>
          </div>
        ) : (
          <>
            <p lang={tag} dir={dir} className="text-[15px]">
              {i.text}
            </p>
            {i.backTranslation ? <p className="mt-1 text-[12px] text-ink-3">Back-translation: {i.backTranslation}</p> : null}
            <button className="text-[12px] text-accent underline" onClick={() => setEdit(true)}>
              Correct
            </button>
          </>
        )}
        {i.stale ? <Badge tone="red">out of date</Badge> : null}
      </td>
      <td className="py-2">
        <ul className="space-y-0.5 text-[12px]">
          {i.checks.map((c, ci) => (
            <li key={`${c.id}-${ci}`} title={c.detail}>
              <span className={c.ok === false ? "text-red-fg" : c.ok ? "text-green-fg" : "text-ink-3"}>{c.ok === false ? "✕" : c.ok ? "✓" : "–"}</span> {c.id}
              {c.ok === false ? <span className="block text-red-fg">{c.detail}</span> : null}
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}

// ── Export ──────────────────────────────────────────────────────────────
export function ExportPanel({ v, act }: { v: V; act: Act }) {
  const [channels, setChannels] = useState(["website", "broadcast"]);
  const [yellow, setYellow] = useState(false);
  const [overlays, setOverlays] = useState(true);
  const [tags, setTags] = useState<string[]>([]);
  const [res, setRes] = useState<ExportResult | null>(null);
  const editionTags = useMemo(() => v.editions.filter((e) => e.status !== "unavailable").map((e) => e.tag), [v.editions]);
  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
      <Card className="space-y-3 self-start p-4">
        <SectionTitle>Export check</SectionTitle>
        <p className="text-[13px] text-ink-3">The server re-checks every line against the current revision, rights, approvals, permission grants and crops. A stale browser tab cannot export an old approval.</p>
        <fieldset>
          <legend className="text-sm font-medium">Channels</legend>
          {["website", "broadcast", "social-video"].map((c) => (
            <label key={c} className="mt-1 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={channels.includes(c)} onChange={(e) => setChannels(e.target.checked ? [...channels, c] : channels.filter((x) => x !== c))} />
              {c}
            </label>
          ))}
        </fieldset>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={yellow} onChange={(e) => setYellow(e.target.checked)} />
          Include reviewed “possible fair use” items (only those with a recorded rationale)
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={overlays} onChange={(e) => setOverlays(e.target.checked)} />
          The receiving editor keeps on-screen labels
        </label>
        <fieldset>
          <legend className="text-sm font-medium">Subtitles for editions</legend>
          {!editionTags.length ? <p className="text-[12.5px] text-ink-3">No editions prepared.</p> : null}
          {editionTags.map((tg) => (
            <label key={tg} className="mt-1 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={tags.includes(tg)} onChange={(e) => setTags(e.target.checked ? [...tags, tg] : tags.filter((x) => x !== tg))} />
              {languageLabel(tg)} ({v.editions.find((e) => e.tag === tg)?.status})
            </label>
          ))}
        </fieldset>
        <Button
          disabled={!channels.length}
          onClick={() =>
            act(async () => {
              setRes(await api<ExportResult>(`/api/stories/${v.story.id}/export`, { json: { channels, includeReviewedYellow: yellow, receiverPreservesOverlays: overlays, editionTags: tags, clientRevisionId: v.revision.id } }));
            })
          }
        >
          Run export check
        </Button>
      </Card>
      <div className="space-y-4">
        {res ? (
          <>
            <Card className={clsx("p-4", res.fatal.length ? "border-red-fg/40" : "")}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={res.fatal.length ? "red" : res.blocked.length ? "yellow" : "green"}>{res.fatal.length ? "Export refused" : res.blocked.length ? "Exported — some items held back" : "Export ready"}</Badge>
                <span className="text-[13px] text-ink-3">
                  Revision {res.revisionNo} · {res.lines.length} included · {res.blocked.length} blocked · {res.missingLines.length} lines without a visual
                </span>
              </div>
              {res.fatal.map((f, i) => (
                <p key={i} role="alert" className="mt-2 rounded bg-red-bg p-2 text-[13px] text-red-fg">
                  {f}
                </p>
              ))}
              {res.lines.length || !res.fatal.length ? (
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  {["shot-list.txt", "manifest.json", "credits.txt"].map((f) => (
                    <a key={f} className="rounded-md border border-rule-2 px-3 py-1.5 hover:bg-paper" href={`/api/stories/${v.story.id}/export/${res.id}/${f}`}>
                      ⬇ {f}
                    </a>
                  ))}
                  {Object.entries(res.subtitles).flatMap(([tg, s]) =>
                    s.blockedReason
                      ? [
                          <span key={tg} className="rounded-md bg-red-bg px-3 py-1.5 text-red-fg">
                            {languageLabel(tg)} subtitles blocked: {s.blockedReason}
                          </span>,
                        ]
                      : ["srt", "vtt"].map((x) => (
                          <a key={tg + x} className="rounded-md border border-rule-2 px-3 py-1.5 hover:bg-paper" href={`/api/stories/${v.story.id}/export/${res.id}/subtitles-${tg}.${x}`}>
                            ⬇ {languageLabel(tg)} .{x}
                          </a>
                        )),
                  )}
                </div>
              ) : null}
            </Card>
            <Card className="p-4">
              <SectionTitle>Included</SectionTitle>
              <ul className="mt-2 space-y-3">
                {res.lines.map((l) => {
                  const a = v.assets.find((x) => x.id === l.assetId);
                  return (
                    <li key={l.assetId + l.sentenceId} className="flex gap-3 text-[13px]">
                      <span className="w-6 text-right font-mono text-ink-3">{l.order}</span>
                      {a ? <Thumb a={a} r={l.rights} label={l.requiredOverlay} className="w-28 shrink-0" /> : null}
                      <div className="min-w-0">
                        <p>{l.caption}</p>
                        <p className="text-ink-3">
                          {l.rights.label} · {l.credit ?? "no credit required"} · approved by {l.approvedBy}
                          {l.requiredOverlay ? ` · on-screen “${l.requiredOverlay}”` : ""}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
            {res.blocked.length ? (
              <Card className="p-4">
                <SectionTitle>Blocked from export</SectionTitle>
                <ul className="mt-2 space-y-2 text-[13px]">
                  {res.blocked.map((b) => (
                    <li key={b.assetId + b.sentenceId}>
                      <span className="font-mono text-ink-3">{b.order}.</span> {v.assets.find((a) => a.id === b.assetId)?.title ?? b.assetId}
                      <ul className="list-disc pl-6 text-red-fg">
                        {b.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
            {res.missingLines.length ? (
              <Card className="p-4 text-[13px]">
                <SectionTitle>Lines with no visual (exported as gaps)</SectionTitle>
                <ul className="mt-2 space-y-1">
                  {res.missingLines.map((m) => (
                    <li key={m.sentenceId}>
                      {m.order}. {m.sentence}
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-ink-3">Run the export check to see exactly what would be included and why anything is held back.</p>
        )}
      </div>
    </div>
  );
}
