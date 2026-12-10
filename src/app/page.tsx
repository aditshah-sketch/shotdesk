import Link from "next/link";
import { redirect } from "next/navigation";
import { IntakeForm } from "@/components/IntakeForm";
import { IconArrow, IconFilm, IconGlobe, IconNews, IconRobot, IconScript, IconSearch, IconShield, IconSpark } from "@/components/icons";
import { prefs } from "@/lib/server/prefs";
import { capabilitySummary } from "@/lib/server/config";
import { isEditor } from "@/lib/server/http";

const STEPS = [
  { icon: IconScript, title: "Paste a script", body: "News, entertainment or sport, in any language." },
  { icon: IconSpark, title: "AI reads it", body: "Finds the place, the local time and what each line needs to show." },
  { icon: IconSearch, title: "Live search", body: "Today's coverage plus openly licensed archives, in the languages used at the scene." },
  { icon: IconShield, title: "Rights-checked shots", body: "Every visual labelled with a reason. Risky ones are rejected, not hidden." },
];

const FEATURES = [
  { icon: IconNews, title: "Breaking news", body: "Matches today's incident to dated, first-party coverage. Old or “file photo” pictures never pass as today's." },
  { icon: IconFilm, title: "Entertainment", body: "Premieres, concerts, award shows. Studio and agency images are flagged; open-licence venue and archive shots are credited." },
  { icon: IconRobot, title: "AI-image checks", body: "Disclosed AI-generated or synthetic images are rejected. Paste any link into Test a visual to see why." },
  { icon: IconGlobe, title: "Indian languages", body: "Read the finished story in any of the 22 scheduled languages and more, with the right script and direction." },
];

export default async function Home() {
  if (!(await isEditor())) redirect("/login?next=/");
  const p = await prefs();
  return (
    <div className="hero-glow">
      <div className="mx-auto max-w-6xl px-4 pb-4 pt-10">
        <div lang="en" dir="ltr">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent-soft px-3 py-1 text-[12.5px] font-semibold text-accent-strong">
            <IconSpark size={14} /> AI visual desk for news &amp; media
          </span>
          <h1 className="mt-4 max-w-3xl font-display text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl">
            Every line of your script, matched to a visual <span className="brand-text">you&apos;re allowed to use.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-[16.5px] text-ink-2">
            ShotDesk reads a news or entertainment script, searches live coverage and open archives, and gives back a shot list where every picture carries its source, date and rights label, or an honest gap.
          </p>
          <ol className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative flex gap-3 rounded-xl border border-rule bg-surface/80 p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-strong">
                  <s.icon />
                </span>
                <span>
                  <span className="block text-[13.5px] font-semibold">
                    <span className="text-ink-3">{i + 1}.</span> {s.title}
                  </span>
                  <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-3">{s.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <IntakeForm dict={p.ui.dict} uiTag={p.uiTag} readerTag={p.readerTag ?? "hi"} capabilities={capabilitySummary()} />
        <section aria-labelledby="built-for" className="mt-14" lang="en" dir="ltr">
          <h2 id="built-for" className="font-display text-2xl font-bold tracking-tight">
            Built for newsrooms and entertainment desks
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl border border-rule bg-surface p-5 shadow-(--shadow-card)">
                <span className="brand-gradient grid size-10 place-items-center rounded-xl text-white">
                  <f.icon size={20} />
                </span>
                <h3 className="mt-4 font-display text-[16px] font-bold">{f.title}</h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{f.body}</p>
              </div>
            ))}
          </div>
          <Link href="/check" className="mt-6 inline-flex items-center gap-2 rounded-xl border border-rule bg-surface px-4 py-3 text-[14px] font-semibold text-accent-strong shadow-(--shadow-card) hover:border-accent/40">
            Got a suspicious picture? Test a visual <IconArrow size={16} />
          </Link>
        </section>
      </div>
    </div>
  );
}
