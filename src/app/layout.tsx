import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { fontVariables } from "./fonts";
import { prefs } from "@/lib/server/prefs";
import { resolveTag } from "@/lib/domain/languages";
import { config } from "@/lib/server/config";

export const metadata: Metadata = {
  title: "ShotDesk AI — rights-safe visuals for news & entertainment",
  description: "Pair each script line with a real, sourced, rights-labelled visual — or an honest gap.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { ui } = await prefs();
  const r = resolveTag(ui.uiTag);
  return (
    <html lang={ui.uiTag} dir={r?.script.dir ?? "ltr"} className={fontVariables}>
      <body className="min-h-dvh antialiased">
        <a href="#main" className="skip-link">
          {ui.t("nav.skip")}
        </a>
        <header className="sticky top-0 z-30 border-b border-rule bg-surface/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
            <Link href="/" className="flex items-center gap-2.5" lang="en" dir="ltr">
              <span className="brand-gradient grid size-8 place-items-center rounded-lg font-display text-[15px] font-extrabold text-white shadow-sm" aria-hidden="true">
                S
              </span>
              <span className="leading-tight">
                <span className="block font-display text-[17px] font-bold tracking-tight">
                  ShotDesk <span className="brand-text">AI</span>
                </span>
                <span className="hidden text-[11.5px] text-ink-3 sm:block">Rights-safe visuals for news &amp; entertainment</span>
              </span>
            </Link>
            <nav aria-label="Main" className="flex flex-wrap gap-1 text-[13.5px] font-medium text-ink-2">
              <Link className="rounded-lg px-3 py-1.5 hover:bg-accent-soft hover:text-accent-strong" href="/">
                {ui.t("nav.newStory")}
              </Link>
              <Link className="rounded-lg px-3 py-1.5 hover:bg-accent-soft hover:text-accent-strong" href="/stories">
                {ui.t("nav.stories")}
              </Link>
              <Link className="rounded-lg px-3 py-1.5 hover:bg-accent-soft hover:text-accent-strong" href="/check" lang="en">
                Test a visual
              </Link>
              <Link className="rounded-lg px-3 py-1.5 hover:bg-accent-soft hover:text-accent-strong" href="/languages" lang="en">
                Languages
              </Link>
            </nav>
            <span className="ml-auto inline-flex items-center gap-2 rounded-full border border-rule bg-paper px-3 py-1 text-[12px] text-ink-2" lang="en">
              <span className={config.liveDisabled() ? "size-2 rounded-full bg-grey-fg" : "size-2 rounded-full bg-green-fg"} aria-hidden="true" />
              {config.newsroom()}
              {config.liveDisabled() ? " · live sources off" : " · live"}
            </span>
          </div>
          {ui.status === "machine-draft" ? <p className="bg-yellow-bg px-4 py-1 text-center text-[12.5px] text-yellow-fg">{ui.t("lang.uiDraft")}</p> : null}
        </header>
        <main id="main">{children}</main>
        <footer className="mt-16 border-t border-rule bg-surface" lang="en" dir="ltr">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-[12.5px] text-ink-3">
            <span>Rights labels are indicative, not legal advice. A human editor reviews every visual before publishing.</span>
            <span>ShotDesk AI · confident triage, not legal clearance</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
