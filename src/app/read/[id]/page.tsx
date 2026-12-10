import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getStory, currentRevision, shotChoices } from "@/lib/server/services/store";
import { getEdition, incidentFor } from "@/lib/server/services/editions";
import { storyView } from "@/lib/server/services/view";
import { uiStrings, machineTranslationUsable } from "@/lib/i18n/server";
import { resolveTag, languageLabel } from "@/lib/domain/languages";
import { countIndependentFamilies } from "@/lib/domain/sources";
import { ReaderControls } from "@/components/ReaderControls";
import { Badge } from "@/components/ui";
import type { TimeValue } from "@/lib/domain/time";

function fmtEventDate(t: TimeValue, tag: string): string | null {
  if (!t.value) return null;
  const d = t.value.slice(0, 10);
  try {
    // The value is already local wall-clock time at the scene: format it as-is (UTC as a neutral carrier).
    const hm = /T(\d{2}):(\d{2})/.exec(t.value);
    const base = new Date(`${d}T${hm ? `${hm[1]}:${hm[2]}` : "12:00"}:00Z`);
    const opts: Intl.DateTimeFormatOptions = hm ? { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" } : { dateStyle: "long", timeZone: "UTC" };
    return `${t.precision === "hour" ? "≈ " : ""}${new Intl.DateTimeFormat(tag, opts).format(base)}`;
  } catch {
    return d;
  }
}
function fmtInstant(iso: string, tag: string, tz: string | null) {
  try {
    // dateStyle/timeStyle cannot be combined with timeZoneName; spell the fields out.
    return new Intl.DateTimeFormat(tag, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz ?? "UTC", timeZoneName: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default async function Reader(props: PageProps<"/read/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const story = getStory(id);
  if (!story) notFound();
  const c = await cookies();
  const requested = (typeof sp.lang === "string" ? sp.lang : null) ?? c.get("sd_reader_lang")?.value ?? story.data.defaultReaderTag;
  const r = resolveTag(requested) ?? resolveTag(story.data.defaultReaderTag)!;
  const tag = r.script.tag;
  const dir = r.script.dir;
  const showOriginal = sp.original === "1";
  const ui = uiStrings(tag);
  const t = ui.t;
  const sameAsScript = tag === story.data.scriptLanguage;
  const ed = sameAsScript ? null : getEdition(id, tag);
  const v = storyView(id)!;
  const inc = incidentFor(id);
  const rev = currentRevision(id);
  const mt = machineTranslationUsable(tag);
  const families = countIndependentFamilies(v.evidence.filter((e) => e.kind === "article" || e.kind === "official").map((e) => e.sourceFamily));
  const items = ed?.items ?? [];
  const byKey = new Map(items.map((i) => [i.source?.id ?? "", i]));
  const status = ed?.edition.status ?? null;
  const rtlNote = dir === "rtl";
  // Interface labels that fell back to English must render as English (LTR),
  // even inside a right-to-left article.
  const L = ui.uiTag !== tag ? ({ lang: "en", dir: "ltr" } as const) : ({} as const);

  // Visuals: chosen shots that are cleared (green/blue) and not ineligible. Social = link only.
  const shots = shotChoices(id)
    .map((ch) => ch.data)
    .flatMap((ch) => {
      const p = v.pairings.find((x) => x.id === ch.pairingId && !x.stale);
      const a = v.assets.find((x) => x.id === ch.assetId);
      const rd = a ? v.rights[a.id] : undefined;
      if (!p || !a || !rd || !["green", "blue"].includes(rd.label) || p.verdict === "ineligible") return [];
      return [{ ch, p, a, rd }];
    })
    .filter((x, i, arr) => arr.findIndex((y) => y.a.id === x.a.id) === i);
  const social = v.assets.filter((a) => v.rights[a.id]?.label === "link-only");

  const isEnglishOrSame = sameAsScript;
  const claimRows = isEnglishOrSame || showOriginal ? v.claims.map((cl) => ({ claim: cl, text: cl.text, lang: story.data.scriptLanguage, item: null as (typeof items)[number] | null })) : v.claims.map((cl) => ({ claim: cl, text: byKey.get(`claim:${cl.id}`)?.text ?? null, lang: tag, item: byKey.get(`claim:${cl.id}`) ?? null }));
  const order = new Map(rev.data.sentences.map((s) => [s.id, s.index]));
  claimRows.sort((a, b) => (order.get(a.claim.sentenceId) ?? 0) - (order.get(b.claim.sentenceId) ?? 0));
  const statusTone = status === "reviewed" ? "green" : status === "stale" || status === "machine-draft" ? "red" : "yellow";
  const headline = showOriginal || isEnglishOrSame ? story.data.title : (byKey.get("headline")?.text ?? null);

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <ReaderControls storyId={id} tag={tag} dict={ui.dict} hasEdition={!!ed} status={status} mtOk={mt.ok} isFixture={story.data.mode === "fixture"} />
      {story.data.mode === "fixture" ? (
        <p className="mt-3 rounded-md bg-yellow-bg px-3 py-2 text-[13px] font-medium text-yellow-fg" lang="en">
          FIXTURE — fictional demo incident. Translations shown are recorded machine output.
        </p>
      ) : null}
      {ui.status === "machine-draft" ? (
        <p className="mt-3 rounded-md bg-grey-bg px-3 py-2 text-[13px] text-grey-fg" lang={tag} dir={dir}>
          {t("lang.uiDraft")}
        </p>
      ) : null}
      {ui.status === "missing" && tag !== "en" ? (
        <p className="mt-3 rounded-md bg-grey-bg px-3 py-2 text-[13px] text-grey-fg" lang="en">
          {t("lang.uiMissing", { lang: languageLabel(tag) })}
        </p>
      ) : null}

      <article lang={showOriginal ? story.data.scriptLanguage : tag} dir={showOriginal ? "ltr" : dir} className="mt-5">
        {showOriginal ? (
          <p className="mb-3 rounded-md border border-ink/20 bg-paper px-3 py-2 text-[13px]" lang="en" dir="ltr">
            Original-language version ({languageLabel(story.data.scriptLanguage)}), shown because you asked for it. This is not a {languageLabel(tag)} edition.
          </p>
        ) : null}

        {!isEnglishOrSame && !showOriginal && (!ed || ed.edition.status === "unavailable") ? (
          <section className="rounded-lg border border-rule bg-surface p-5">
            <h1 className="text-xl font-bold">{t("reader.unavailableTitle", { lang: r.language.nativeName })}</h1>
            <p className="mt-2 text-ink-2">{t("reader.unavailableBody", { reason: ed?.edition.unavailableReason ?? (mt.ok ? "" : (mt.reason ?? "")) })}</p>
          </section>
        ) : (
          <>
            {status && !showOriginal && !isEnglishOrSame ? (
              <p className="mb-4" role="note">
                <Badge tone={statusTone}><span {...L}>{t(`reader.status.${status}` as never, { name: ed?.edition.reviewedBy ?? "" })}</span></Badge>
                {status !== "reviewed" && status !== "human-authored" ? <span {...L} className="mt-1 block text-[12.5px] text-ink-3">{t("reader.machineDisclosure")}</span> : null}
              </p>
            ) : null}
            <h1 className="font-display text-[28px] font-bold leading-snug">{headline ?? story.data.title}</h1>

            <section className="mt-5 rounded-lg border border-rule bg-surface p-4" aria-labelledby="ww">
              <h2 {...L} id="ww" className="text-[13px] font-semibold text-ink-3">
                {t("reader.whereWhen")}
              </h2>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
                <dt {...L} className="text-ink-3">{t("reader.where")}</dt>
                <dd>
                  {inc?.location.name ? (
                    <>
                      <bdi dir="ltr">
                        {inc.location.name}
                        {inc.location.country ? `, ${inc.location.country}` : ""}
                      </bdi>
                      {inc.location.localNames[0] ? (
                        <span className="text-ink-3">
                          {" "}
                          (<bdi lang="und">{inc.location.localNames[0]}</bdi>)
                        </span>
                      ) : null}
                    </>
                  ) : (
                    t("reader.placeUnknown")
                  )}
                </dd>
                <dt {...L} className="text-ink-3">{t("reader.when")}</dt>
                <dd>
                  {inc && fmtEventDate(inc.eventTime, tag) ? (
                    <>
                      <bdi>{fmtEventDate(inc.eventTime, tag)}</bdi>
                      {inc.eventTime.partOfDay ? <span className="text-ink-3"> · {inc.eventTime.partOfDay}</span> : null}
                      <span {...L} className="block text-[12.5px] text-ink-3">
                        {t("reader.localTime", { tz: inc.location.timezone ?? "?" })} — {t("reader.yourTime")}
                      </span>
                    </>
                  ) : (
                    t("reader.timeUnknown")
                  )}
                </dd>
              </dl>
              <p {...L} className="mt-2 text-[12.5px] text-ink-3">
                {t("reader.updated", { time: "\u2068" + fmtInstant(inc?.asOf ?? rev.data.createdAt, tag, inc?.location.timezone ?? null) + "\u2069" })} · {t("reader.sourceCount", { n: families })}
              </p>
            </section>

            <section className="mt-6" aria-labelledby="rep">
              <h2 {...L} id="rep" className="text-[13px] font-semibold text-ink-3">
                {t("reader.reported")}
              </h2>
              <ol className="mt-2 space-y-3">
                {claimRows.map(({ claim, text, lang, item }) => (
                  <li key={claim.id} className="rounded-lg border border-rule bg-surface p-4">
                    {text ? (
                      <p lang={lang} className="text-[17px] leading-relaxed">
                        {text}
                      </p>
                    ) : (
                      <p className="text-ink-3">—</p>
                    )}
                    {item?.stale ? <Badge tone="red">{t("reader.status.stale")}</Badge> : null}
                    {item && item.checks.some((x) => x.ok === false) ? <Badge tone="red">{t("reader.status.machine-draft")}</Badge> : null}
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[13px] text-accent"><span {...L}>{t("reader.inspect")}</span></summary>
                      <div className="mt-2 space-y-2 text-[13px]" dir="ltr">
                        <p>
                          <span className="text-ink-3">{t("reader.originalText")}: </span>
                          <q lang={story.data.scriptLanguage}>{claim.text}</q>
                        </p>
                        <p className="text-ink-3">
                          {claim.kind}
                          {claim.attribution ? ` · ${claim.attribution}` : ""}
                          {claim.qualifiers.length ? ` · ${claim.qualifiers.join(", ")}` : ""} · v{claim.version}
                        </p>
                        {item ? (
                          <ul className="space-y-0.5">
                            {item.checks.map((ck, ci) => (
                              <li key={`${ck.id}-${ci}`}>
                                {ck.ok === false ? "✕" : ck.ok ? "✓" : "–"} {ck.id}: {ck.detail}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        <ul className="space-y-0.5">
                          {v.evidence.slice(0, 4).map((e) => (
                            <li key={e.id}>
                              <a className="text-accent underline" href={e.url} target="_blank" rel="noreferrer noopener">
                                {e.publisher ?? e.url}
                              </a>
                              {e.title ? <span lang={e.language ?? undefined}> — {e.title}</span> : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </details>
                  </li>
                ))}
              </ol>
            </section>

            <section className="mt-6" aria-labelledby="vis">
              <h2 {...L} id="vis" className="text-[13px] font-semibold text-ink-3">
                {t("reader.visuals")}
              </h2>
              {!shots.length ? <p className="mt-2 text-ink-3">{t("reader.noVisuals")}</p> : null}
              <div className="mt-2 grid gap-4 sm:grid-cols-2">
                {shots.map(({ ch, p, a, rd }) => {
                  const cap = showOriginal || isEnglishOrSame ? p.caption : (byKey.get(`caption:${ch.sentenceId}`)?.text ?? null);
                  const label = p.requiredLabel ? (showOriginal || isEnglishOrSame ? p.requiredLabel : (byKey.get(`label:${ch.sentenceId}`)?.text ?? t("reader.fileLabel"))) : null;
                  return (
                    <figure key={a.id} className="overflow-hidden rounded-lg border border-rule bg-surface">
                      <div className="relative aspect-video bg-grey-bg">
                        {a.previewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={a.previewUrl} alt={a.visibleContent ?? a.description ?? ""} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                        ) : null}
                        {label ? <span className="absolute bottom-[6%] start-[4%] rounded bg-black/75 px-2 py-0.5 text-[12px] font-bold text-white">{label}</span> : null}
                      </div>
                      <figcaption className="space-y-1 p-3 text-[14px]">
                        <p>{p.role === "context" ? <Badge tone="grey">{t("reader.archiveImage")}</Badge> : <Badge tone="blue">{t("reader.incidentImage")}</Badge>}</p>
                        {cap ? <p>{cap}</p> : null}
                        <p className="text-[12.5px] text-ink-3" dir="ltr">
                          {t("reader.credit")}: <bdi>{rd.credit ?? "—"}</bdi>
                        </p>
                        <p className="text-[12.5px]">
                          <Badge tone={rd.label === "green" ? "green" : "blue"}>{t(`rights.${rd.label}` as never)}</Badge>{" "}
                          <a className="text-accent underline" href={a.sourceUrl} target="_blank" rel="noreferrer noopener">
                            {t("common.original")}
                          </a>
                        </p>
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
              {social.length ? (
                <ul className="mt-4 space-y-1 text-[14px]">
                  {social.map((s) => (
                    <li key={s.id}>
                      {t("reader.linkOnly")}:{" "}
                      <a href={s.sourceUrl} rel="noreferrer noopener nofollow ugc" target="_blank" className="text-accent underline" dir="ltr">
                        <bdi>{s.creator ?? s.sourceUrl}</bdi> ({s.flags.socialPlatform ?? s.publisher})
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          </>
        )}
        <p {...L} className="mt-8 text-[12.5px] text-ink-3">{t("reader.disclaimer")}</p>
        {rtlNote ? <span className="sr-only">right-to-left</span> : null}
      </article>
    </div>
  );
}
