import Link from "next/link";
import { redirect } from "next/navigation";
import { storyIndex } from "@/lib/server/services/view";
import { isEditor } from "@/lib/server/http";
import { TAXONOMY, REACH, STAGES } from "@/lib/domain/taxonomy";
import { LANGUAGES, languageLabel } from "@/lib/domain/languages";
import { describeTime } from "@/lib/domain/time";
import { Badge } from "@/components/ui";
import { EN } from "@/lib/i18n/en";

const sel = "rounded-md border border-rule-2 bg-surface px-2 py-1.5 text-sm";

export default async function Stories(props: PageProps<"/stories">) {
  if (!(await isEditor())) redirect("/login?next=/stories");
  const sp = await props.searchParams;
  const f = Object.fromEntries(["section", "subsection", "reach", "stage", "edition", "mode"].map((k) => [k, typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined]));
  const stories = storyIndex(f);
  const section = TAXONOMY.find((s) => s.id === f.section);
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-2xl font-bold">Stories</h1>
      <form className="mt-4 flex flex-wrap items-end gap-3" method="get">
        <label className="text-[12.5px] text-ink-3">
          Desk
          <select name="section" defaultValue={f.section ?? ""} className={`${sel} block`}>
            <option value="">All desks</option>
            {TAXONOMY.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12.5px] text-ink-3">
          Subsection
          <select name="subsection" defaultValue={f.subsection ?? ""} className={`${sel} block`}>
            <option value="">All</option>
            {(section ? [section] : TAXONOMY).flatMap((s) =>
              s.subsections.map((x) => (
                <option key={x.id} value={x.id}>
                  {section ? x.label : `${s.label} › ${x.label}`}
                </option>
              )),
            )}
          </select>
        </label>
        <label className="text-[12.5px] text-ink-3">
          Reach
          <select name="reach" defaultValue={f.reach ?? ""} className={`${sel} block`}>
            <option value="">Any</option>
            {REACH.map((r) => (
              <option key={r} value={r}>
                {EN[`reach.${r}` as keyof typeof EN]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12.5px] text-ink-3">
          Stage
          <select name="stage" defaultValue={f.stage ?? ""} className={`${sel} block`}>
            <option value="">Any</option>
            {STAGES.map((r) => (
              <option key={r} value={r}>
                {EN[`stage.${r}` as keyof typeof EN]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12.5px] text-ink-3">
          Edition available
          <select name="edition" defaultValue={f.edition ?? ""} className={`${sel} block`}>
            <option value="">Any</option>
            {LANGUAGES.flatMap((l) => l.scripts.map((s) => ({ tag: s.tag, label: languageLabel(s.tag) }))).map((x) => (
              <option key={x.tag} value={x.tag}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12.5px] text-ink-3">
          Data
          <select name="mode" defaultValue={f.mode ?? ""} className={`${sel} block`}>
            <option value="">Live and fixture</option>
            <option value="live">Live only</option>
            <option value="fixture">Fixture only</option>
          </select>
        </label>
        <button className="rounded-md bg-ink px-3 py-1.5 text-sm text-white">Filter</button>
      </form>
      <ul className="mt-6 divide-y divide-rule rounded-lg border border-rule bg-surface">
        {stories.length === 0 ? <li className="p-6 text-ink-3">No stories match these filters.</li> : null}
        {stories.map((s) => (
          <li key={s.id} className="flex flex-wrap items-start gap-3 p-4">
            <div className="min-w-0 flex-1">
              <Link href={`/stories/${s.id}`} className="font-medium hover:underline">
                {s.title}
              </Link>
              <p className="mt-0.5 text-[13px] text-ink-3">
                {s.incidents.map((i) => `${i.place ?? "place not established"}${i.country ? `, ${i.country}` : ""} · ${describeTime(i.eventTime)}`).join(" | ")} · script in {languageLabel(s.scriptLanguage)}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {s.taxonomy.map((t) => (
                  <Badge key={t.subsectionId + t.role} tone={t.role === "primary" ? "ink" : "grey"}>
                    {EN[`tax.${t.subsectionId}` as keyof typeof EN] ?? t.subsectionId}
                  </Badge>
                ))}
                {s.incidents.map((i, k) => (
                  <Badge key={k} tone="grey">
                    {EN[`reach.${i.reach}` as keyof typeof EN]} · {EN[`stage.${i.stage}` as keyof typeof EN]}
                  </Badge>
                ))}
                {s.editions.map((e) => (
                  <Badge key={e.tag} tone={e.status === "reviewed" ? "green" : e.status === "unavailable" || e.status === "stale" ? "grey" : "yellow"}>
                    {languageLabel(e.tag)}: {e.status}
                  </Badge>
                ))}
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              {s.mode === "fixture" ? <Badge tone="yellow">FIXTURE</Badge> : <Badge tone="blue">live</Badge>}
              <Link className="text-sm text-accent hover:underline" href={`/read/${s.id}?lang=${encodeURIComponent(s.defaultReaderTag)}`}>
                Reader
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
