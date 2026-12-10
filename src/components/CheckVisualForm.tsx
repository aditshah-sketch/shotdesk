"use client";

import { useState } from "react";
import { api } from "@/lib/client/t";
import { Badge, Button, Card, Field, inputCls, RIGHTS_ICON, RIGHTS_TONE } from "./ui";
import type { VisualCheck } from "@/lib/server/services/check-visual";

const STATE_TONE = { pass: "green", fail: "red", unknown: "yellow", "not-checked": "grey" } as const;
const STATE_TEXT = { pass: "Pass", fail: "Fail", unknown: "Needs a human", "not-checked": "Not checked" } as const;
const VERDICT = {
  rejected: { tone: "red", text: "Rejected" },
  "needs-review": { tone: "yellow", text: "Needs editor review" },
  "usable-context": { tone: "blue", text: "Context only" },
  usable: { tone: "green", text: "Usable" },
} as const;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function CheckVisualForm() {
  const [url, setUrl] = useState("");
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<VisualCheck | null>(null);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setRes(null);
    try {
      setRes(await api<VisualCheck>("/api/check-visual", { json: { url, incidentDate: date || null } }));
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card className="mt-6 p-4">
        <form onSubmit={run} className="grid gap-4 sm:grid-cols-[1fr_11rem]">
          <Field label="Link to the picture or its page" htmlFor="cv-url">
            <input id="cv-url" className={inputCls} type="url" required placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
          <Field label="Incident date" htmlFor="cv-date" hint="Used for the date check">
            <input id="cv-date" className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy || !url}>
              {busy ? "Checking…" : "Check this visual"}
            </Button>
          </div>
        </form>
      </Card>
      {err ? (
        <p role="alert" className="mt-4 rounded-md border border-red-fg/30 bg-red-bg p-3 text-sm text-red-fg">
          {err}
        </p>
      ) : null}
      {res ? (
        <section aria-live="polite" className="mt-6 space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={VERDICT[res.verdict].tone}>{VERDICT[res.verdict].text}</Badge>
              <Badge tone={RIGHTS_TONE[res.rights.label]} title={res.rights.reason}>
                {RIGHTS_ICON[res.rights.label]} rights: {res.rights.label}
              </Badge>
            </div>
            <p className="mt-2 font-medium">{res.summary}</p>
            <dl className="mt-3 grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-ink-3">Read from</dt>
              <dd>{res.found.via}</dd>
              {res.found.title ? (<><dt className="text-ink-3">Title</dt><dd dir="auto">{res.found.title}</dd></>) : null}
              {res.found.publisher ? (<><dt className="text-ink-3">Publisher</dt><dd>{res.found.publisher}</dd></>) : null}
              {res.found.creator ? (<><dt className="text-ink-3">Credit</dt><dd>{res.found.creator}</dd></>) : null}
              {res.found.caption ? (<><dt className="text-ink-3">Caption</dt><dd dir="auto">{res.found.caption}</dd></>) : null}
              {res.found.licence ? (<><dt className="text-ink-3">Licence</dt><dd>{res.found.licence}</dd></>) : null}
              {res.found.posted ? (<><dt className="text-ink-3">Posted</dt><dd>{res.found.posted}</dd></>) : null}
              {res.found.captured ? (<><dt className="text-ink-3">Taken</dt><dd>{res.found.captured}</dd></>) : null}
              {res.rights.credit ? (<><dt className="text-ink-3">Credit line</dt><dd>{res.rights.credit}</dd></>) : null}
            </dl>
          </Card>
          <Card>
            <ul className="divide-y divide-rule">
              {res.checks.map((c) => (
                <li key={c.key} className="flex gap-3 p-3 text-sm">
                  <span className="w-28 shrink-0">
                    <Badge tone={STATE_TONE[c.state]}>{STATE_TEXT[c.state]}</Badge>
                  </span>
                  <span>
                    <span className="font-medium">{c.name}.</span> {c.note}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
      <p className="mt-6 text-[12.5px] text-ink-3">Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing.</p>
    </>
  );
}
