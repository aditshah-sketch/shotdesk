import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { fontVariables } from "./fonts";
import { prefs } from "@/lib/server/prefs";
import { resolveTag } from "@/lib/domain/languages";
import { config } from "@/lib/server/config";

export const metadata: Metadata = {
  title: "ShotDesk — rights-safe visuals for breaking news",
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
        <header className="border-b border-rule bg-surface">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="flex items-baseline gap-2" lang="en" dir="ltr">
              <span className="font-serif text-xl font-bold tracking-tight">ShotDesk</span>
              <span className="hidden text-[13px] text-ink-3 sm:inline">{ui.t("app.tagline")}</span>
            </Link>
            <nav aria-label="Main" className="flex flex-wrap gap-1 text-sm">
              <Link className="rounded px-2.5 py-1.5 hover:bg-paper" href="/">
                {ui.t("nav.newStory")}
              </Link>
              <Link className="rounded px-2.5 py-1.5 hover:bg-paper" href="/stories">
                {ui.t("nav.stories")}
              </Link>
              <Link className="rounded px-2.5 py-1.5 hover:bg-paper" href="/check" lang="en">
                Test a visual
              </Link>
              <Link className="rounded px-2.5 py-1.5 hover:bg-paper" href="/languages">
                Language coverage
              </Link>
            </nav>
            <span className="ml-auto text-[12px] text-ink-3" lang="en">
              {config.newsroom()}
              {config.liveDisabled() ? " · live providers disabled" : ""}
            </span>
          </div>
          {ui.status === "machine-draft" ? <p className="bg-yellow-bg px-4 py-1 text-center text-[12.5px] text-yellow-fg">{ui.t("lang.uiDraft")}</p> : null}
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
