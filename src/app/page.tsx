import { IntakeForm } from "@/components/IntakeForm";
import { prefs } from "@/lib/server/prefs";
import { capabilitySummary } from "@/lib/server/config";
import { isEditor } from "@/lib/server/http";
import { redirect } from "next/navigation";

export default async function Home() {
  if (!(await isEditor())) redirect("/login?next=/");
  const p = await prefs();
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="font-serif text-3xl font-bold tracking-tight">Paste a script. Get a sourced shot for every line — or an honest gap.</h1>
      <p className="mt-2 max-w-3xl text-ink-2">
        ShotDesk reads the script, works out where and when the incident happened in local time, searches in the languages people at the scene use, and labels every visual by rights before anything reaches an edit. The story can then be read in any Indian language you choose — separately from the
        language the script was written in.
      </p>
      <IntakeForm dict={p.ui.dict} uiTag={p.uiTag} readerTag={p.readerTag ?? "hi"} capabilities={capabilitySummary()} />
    </div>
  );
}
