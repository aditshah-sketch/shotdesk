"use client";

import { useRef, useState } from "react";
import clsx from "clsx";
import { makeT, type Dict } from "@/lib/client/t";
import { Button, Card, Field, inputCls } from "./ui";

type Kind = "upload" | "correction-only" | "decline" | "contact";

export function ContributorForm(p: { token: string; dict: Dict; tag: string; sentence: string; scopeChanged: boolean; gap: string; proposedUse: string; channels: string[]; credit: string; expiresAt: string | null }) {
  const t = makeT(p.dict);
  // One key per form, made on first submit, so a retry is recognised as the same answer.
  const idemRef = useRef<string | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mine, setMine] = useState<"yes" | "no" | "">("");

  if (done)
    return (
      <Card className="mt-6 p-5 text-center" role="status">
        <p className="text-lg">{t("c.thanks")}</p>
      </Card>
    );

  return (
    <form
      className="mt-5 space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!kind) return;
        setBusy(true);
        setErr(null);
        const fd = new FormData(e.currentTarget);
        fd.set("kind", kind);
        idemRef.current ??= typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        fd.set("idempotencyKey", idemRef.current);
        fd.set("consentLanguage", p.tag);
        if (mine) fd.set("authorship", mine === "yes" ? "I took this photo myself" : "Someone else took it");
        // Retry once on network failure; the idempotency key makes this safe.
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await fetch(`/api/c/${p.token}`, { method: "POST", body: fd });
            const data = (await res.json().catch(() => ({}))) as { error?: string };
            if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
            setDone(true);
            break;
          } catch (x) {
            if (attempt === 1 || !(x instanceof TypeError)) setErr((x as Error).message);
          }
        }
        setBusy(false);
      }}
    >
      <Card className="space-y-3 p-4">
        <p className="text-[13px] font-medium text-ink-3">{t("c.sentence")}</p>
        <p className="text-[17px] leading-relaxed">“{p.sentence}”</p>
        {p.scopeChanged ? <p className="rounded bg-yellow-bg p-2 text-[13px] text-yellow-fg">{t("c.scopeChanged")}</p> : null}
        <p className="text-[14px] text-ink-2">{p.gap}</p>
        <dl className="space-y-1 text-[14px]">
          <dt className="text-ink-3">{t("c.use")}</dt>
          <dd>{p.proposedUse}</dd>
          <dt className="text-ink-3">{t("c.channels")}</dt>
          <dd>{p.channels.join(", ")}</dd>
          {p.credit ? (
            <>
              <dt className="text-ink-3">{t("c.creditAs")}</dt>
              <dd>{p.credit}</dd>
            </>
          ) : null}
        </dl>
        <p className="rounded bg-red-bg/60 p-2 text-[13px] text-red-fg">{t("c.safety")}</p>
        <p className="text-[12.5px] text-ink-3">{t("c.private")}</p>
      </Card>

      <fieldset className="grid gap-2">
        {(
          [
            ["upload", "c.option.upload"],
            ["correction-only", "c.option.correct"],
            ["contact", "c.option.contact"],
            ["decline", "c.option.decline"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className={clsx("flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 text-[16px]", kind === k ? "border-ink bg-surface ring-1 ring-ink" : "border-rule-2 bg-surface")}>
            <input type="radio" name="kindChoice" checked={kind === k} onChange={() => setKind(k)} className="h-5 w-5" />
            {t(label)}
          </label>
        ))}
      </fieldset>

      {kind === "upload" ? (
        <Card className="space-y-4 p-4">
          <Field label={t("c.file")} htmlFor="file" hint="JPEG, PNG or WebP · max 15 MB">
            <input id="file" name="file" type="file" accept="image/jpeg,image/png,image/webp" required className="block w-full text-sm" />
          </Field>
          <fieldset>
            <legend className="text-sm font-medium">{t("c.authorship")}</legend>
            <div className="mt-1 flex gap-4">
              <label className="flex items-center gap-2">
                <input type="radio" name="mine" checked={mine === "yes"} onChange={() => setMine("yes")} required /> {t("c.authorship.yes")}
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="mine" checked={mine === "no"} onChange={() => setMine("no")} /> {t("c.authorship.no")}
              </label>
            </div>
          </fieldset>
          <Field label={t("c.capture")} htmlFor="cap">
            <input id="cap" name="captureDetails" className={inputCls} />
          </Field>
          <Field label={t("c.uncertainty")} htmlFor="unc">
            <input id="unc" name="uncertainty" className={inputCls} />
          </Field>
          <Field label={t("c.thirdParty")} htmlFor="tp">
            <input id="tp" name="thirdParty" className={inputCls} />
          </Field>
          <Field label={t("c.creditName")} htmlFor="credit">
            <input id="credit" name="credit" defaultValue={p.credit} className={inputCls} />
          </Field>
          <fieldset>
            <legend className="text-sm font-medium">{t("c.permission")}</legend>
            {p.channels.map((c) => (
              <label key={c} className="mt-1 flex items-center gap-2">
                <input type="checkbox" name="channels" value={c} defaultChecked /> {c}
              </label>
            ))}
          </fieldset>
          <Field label={t("c.geography")} htmlFor="geo">
            <input id="geo" name="geography" defaultValue="all territories" className={inputCls} />
          </Field>
          <Field label={t("c.expiry")} htmlFor="exp">
            <input id="exp" name="expiresAt" type="date" className={inputCls} />
          </Field>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="allowEdits" /> {t("c.allowEdits")}
          </label>
          <label className="flex items-start gap-2 rounded bg-paper p-2 font-medium">
            <input type="checkbox" name="consent" required className="mt-1" /> {t("c.consent")}
          </label>
        </Card>
      ) : null}
      {kind === "correction-only" ? (
        <Field label={t("c.correction")} htmlFor="corr">
          <textarea id="corr" name="correction" required rows={4} className={inputCls} />
        </Field>
      ) : null}

      {err ? (
        <p role="alert" className="rounded bg-red-bg p-2 text-sm text-red-fg">
          {err}
        </p>
      ) : null}
      <Button type="submit" className="w-full min-h-12 text-base" disabled={!kind || busy}>
        {busy ? t("c.sending") : t("c.submit")}
      </Button>
      {p.expiresAt ? <p className="text-center text-[12px] text-ink-3">⏱ {new Date(p.expiresAt).toLocaleString(p.tag)}</p> : null}
    </form>
  );
}
