import clsx from "clsx";
import type { ReactNode } from "react";

export function Badge({ tone, children, title }: { tone: "green" | "blue" | "yellow" | "red" | "grey" | "ink"; children: ReactNode; title?: string }) {
  const map = {
    green: "bg-green-bg text-green-fg border-green-fg/25",
    blue: "bg-blue-bg text-blue-fg border-blue-fg/25",
    yellow: "bg-yellow-bg text-yellow-fg border-yellow-fg/30",
    red: "bg-red-bg text-red-fg border-red-fg/25",
    grey: "bg-grey-bg text-grey-fg border-grey-fg/20",
    ink: "bg-ink text-white border-ink",
  } as const;
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[12px] font-medium leading-5", map[tone])}>
      {children}
    </span>
  );
}

export const RIGHTS_TONE = { green: "green", blue: "blue", yellow: "yellow", excluded: "red", hold: "grey", "link-only": "grey" } as const;
export const RIGHTS_ICON = { green: "●", blue: "◆", yellow: "▲", excluded: "✕", hold: "‖", "link-only": "↗" } as const;
export const VERDICT_TONE = { eligible: "green", review: "yellow", ineligible: "red" } as const;
export const DIM_TONE = { supported: "green", contradicted: "red", unknown: "yellow", "not-required": "grey" } as const;

export function Button({ variant = "primary", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  return (
    <button
      {...p}
      className={clsx(
        "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-accent text-white shadow-sm shadow-accent/30 hover:bg-accent-strong",
        variant === "secondary" && "border border-rule-2 bg-surface text-ink hover:border-accent/40 hover:bg-accent-soft",
        variant === "ghost" && "text-ink-2 hover:bg-paper",
        variant === "danger" && "border border-red-fg/30 bg-red-bg text-red-fg hover:bg-red-bg/70",
        className,
      )}
    />
  );
}

export function Card({ className, children, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...p} className={clsx("rounded-xl border border-rule bg-surface shadow-(--shadow-card)", className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">
      {children}
    </h2>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: ReactNode; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint ? <p className="text-[12.5px] text-ink-3">{hint}</p> : null}
    </div>
  );
}

export const inputCls = "w-full rounded-lg border border-rule-2 bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-ink-3 focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/30";
