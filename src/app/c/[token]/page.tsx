import { resolveToken } from "@/lib/server/services/contributor";
import { uiStrings } from "@/lib/i18n/server";
import { resolveTag } from "@/lib/domain/languages";
import { config } from "@/lib/server/config";
import { ContributorForm } from "@/components/ContributorForm";

export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function Contribute(props: PageProps<"/c/[token]">) {
  const { token } = await props.params;
  const st = resolveToken(token);
  if (!st.ok) {
    const ui = uiStrings("en");
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-lg">{st.reason === "used" ? ui.t("c.used") : ui.t("c.expired")}</p>
      </div>
    );
  }
  const a = st.assignment;
  const r = resolveTag(a.contributorLanguage) ?? resolveTag("en")!;
  const ui = uiStrings(r.script.tag);
  return (
    <div lang={ui.uiTag} dir={resolveTag(ui.uiTag)?.script.dir ?? "ltr"} className="mx-auto max-w-lg px-4 py-6">
      {a.demo ? <p className="mb-3 rounded-md bg-yellow-bg px-3 py-2 text-[13px] font-medium text-yellow-fg">{ui.t("c.demo")}</p> : null}
      {ui.status === "machine-draft" ? <p className="mb-3 rounded-md bg-grey-bg px-3 py-2 text-[12.5px] text-grey-fg">{ui.t("lang.uiDraft")}</p> : null}
      <h1 className="text-2xl font-bold">{ui.t("c.title")}</h1>
      <p className="text-ink-3">{ui.t("c.from", { newsroom: a.newsroom || config.newsroom() })}</p>
      <ContributorForm
        token={token}
        dict={ui.dict}
        tag={ui.uiTag}
        sentence={st.currentSentence ?? a.sentenceSnapshot}
        scopeChanged={!!st.currentSentence && st.currentSentence !== a.sentenceSnapshot}
        gap={a.gap}
        proposedUse={a.proposedUse}
        channels={a.channels}
        credit={a.creditSuggestion}
        expiresAt={a.expiresAt}
      />
    </div>
  );
}
