import { capabilities } from "@/lib/i18n/server";
import { list } from "@/lib/server/db";
import { Badge } from "@/components/ui";

export const dynamic = "force-dynamic";

const tone = (v: string) => (["passed-smoke", "glyphs-covered", "base", "recorded", "reviewed"].includes(v) ? "green" : ["machine-draft", "not-tested", "not-checked", "none-recorded"].includes(v) ? "yellow" : ["failed-smoke", "glyphs-missing", "error"].includes(v) ? "red" : "grey");

export default function Languages() {
  const reviewed = new Set(list<{ tag: string }>("language_editions", { status: "reviewed" }).map((e) => e.data.tag));
  const cap = capabilities(reviewed);
  const requests = list<{ name: string; requestedAt: string }>("language_requests", {}).map((r) => r.data);
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="font-display text-2xl font-bold">Language coverage matrix</h1>
      <p className="mt-2 max-w-3xl text-ink-2">
        Measured, not claimed. Each writing system is tracked separately. <b>Technical availability</b> (fonts, input, export) is not the same as <b>machine-draft quality</b>, and neither is the same as <b>fluent human review</b>. No edition is marked reviewed unless a named person reviewed it.
      </p>
      <p className="mt-1 text-[13px] text-ink-3">
        Machine-translation smoke test: {cap.method ?? "not yet run"}
        {cap.model ? ` · model ${cap.model}` : ""}
        {cap.generatedAt ? ` · measured ${new Date(cap.generatedAt).toLocaleString()}` : ""}
      </p>
      <div className="mt-4 overflow-x-auto rounded-lg border border-rule bg-surface">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-paper text-ink-3">
            <tr>
              <th className="px-3 py-2 font-medium">Language</th>
              <th className="px-3 font-medium">Script · tag</th>
              <th className="px-3 font-medium">Group</th>
              <th className="px-3 font-medium">Interface text</th>
              <th className="px-3 font-medium">Machine translation</th>
              <th className="px-3 font-medium">Smoke checks</th>
              <th className="px-3 font-medium">Caption glyphs</th>
              <th className="px-3 font-medium">Human authoring</th>
              <th className="px-3 font-medium">Fluent review</th>
            </tr>
          </thead>
          <tbody>
            {cap.rows.map((r) => (
              <tr key={r.tag} className="border-t border-rule align-top">
                <td className="px-3 py-2">
                  <span lang={r.tag} dir={r.dir} className="text-[15px]">
                    {r.nativeName}
                  </span>
                  <span className="block text-ink-3">{r.language}</span>
                </td>
                <td className="px-3 py-2">
                  {r.script} {r.dir === "rtl" ? "(RTL)" : ""}
                  <span className="block font-mono text-[12px] text-ink-3">{r.tag}</span>
                </td>
                <td className="px-3 py-2">{r.group === "eighth-schedule" ? "Eighth Schedule" : r.group === "base" ? "base" : "additional"}</td>
                <td className="px-3 py-2">
                  <Badge tone={tone(r.interface)}>{r.interface}</Badge>
                </td>
                <td className="px-3 py-2">
                  <Badge tone={tone(r.machineTranslation)}>{r.machineTranslation}</Badge>
                </td>
                <td className="px-3 py-2 text-[12px]">
                  {r.smokeChecks
                    ? Object.entries(r.smokeChecks).map(([k, v]) => (
                        <span key={k} className={v === false ? "text-red-fg" : v ? "text-green-fg" : "text-ink-3"}>
                          {v === false ? "✕" : v ? "✓" : "–"}
                          {k}{" "}
                        </span>
                      ))
                    : "—"}
                </td>
                <td className="px-3 py-2">
                  <Badge tone={tone(r.captions)}>{r.captions}</Badge>
                  {r.glyphMissing.length ? <span className="block text-[11.5px] text-red-fg">missing: {r.glyphMissing.slice(0, 6).join(" ")}</span> : null}
                </td>
                <td className="px-3 py-2">
                  <Badge tone="green">available</Badge>
                </td>
                <td className="px-3 py-2">
                  <Badge tone={tone(r.humanReview)}>{r.humanReview}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="mt-8 text-lg font-semibold">Requested languages ({requests.length})</h2>
      <ul className="mt-2 list-disc pl-6 text-sm">
        {requests.map((r, i) => (
          <li key={i}>
            {r.name} <span className="text-ink-3">· {new Date(r.requestedAt).toLocaleDateString()}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
