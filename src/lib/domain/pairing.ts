// Sentence-level shot decisions. A visual and a sentence are evaluated
// separately: what the asset establishes, and what the words demand.
// Rights are NOT decided here (see rights.ts); this decides eligibility for
// one exact clause. Model proposals may fill in "visible" facts, but the gates
// below are deterministic.

import { assertsDepiction, evidenceDemandingWords } from "./text";
import { dateOf, describeTime, detectOldPictureWording, relationToIncidentDate } from "./time";
import type { Asset, Claim, Dimension, DimensionResult, DimState, Incident, Lane, PairingDecision } from "./types";

export interface ModelVisualAssessment {
  subject?: { state: DimState; note: string };
  location?: { state: DimState; note: string };
  action?: { state: DimState; note: string };
  clarity?: { state: DimState; note: string };
  viewerImpression?: string;
}

const dim = (state: DimState, note: string, evidenceIds: string[] = []): DimensionResult => ({ state, note, evidenceIds });

function fold(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

/** Deterministic place match: any known name of the incident location appears in the asset's own metadata. */
export function locationMatch(asset: Asset, names: string[]): { state: DimState; note: string } {
  const hay = fold([asset.title, asset.description, asset.categories.join(" "), asset.excerpt].filter(Boolean).join(" \n "));
  const useful = names.map((n) => n.trim()).filter((n) => n.length >= 3 || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(n));
  for (const n of useful) {
    if (hay.includes(fold(n))) return { state: "supported", note: `Asset metadata names “${n}”.` };
  }
  // Partial: the first significant token of a multi-word place (e.g. "Shibuya" in "Shibuya Station")
  for (const n of useful) {
    const head = n.split(/[\s,]+/).find((t) => t.length >= 4);
    if (head && hay.includes(fold(head))) return { state: "unknown", note: `Asset metadata mentions “${head}” but not the exact place “${n}”.` };
  }
  return { state: "unknown", note: "Asset metadata does not name the place; location cannot be established from the image alone." };
}

export interface PairingInput {
  id: string;
  storyId: string;
  revisionId: string;
  sentenceId: string;
  clauseId: string;
  clauseText: string;
  claims: Claim[];
  incident: Incident | null;
  asset: Asset;
  model?: ModelVisualAssessment | null;
  now?: string;
}

export function evaluatePairing(p: PairingInput): PairingDecision {
  const { asset, incident } = p;
  const role: Lane = asset.lane;
  const clause = p.clauseText;
  const depiction = assertsDepiction(clause);
  const words = evidenceDemandingWords(clause);
  const incidentDate = incident ? dateOf(incident.eventTime) : null;
  const tz = incident?.location.timezone ?? null;
  const locNames = [
    ...(incident ? [incident.location.name, ...incident.location.localNames] : []),
    ...p.claims.flatMap((c) => c.entities.filter((e) => e.type === "place").flatMap((e) => [e.text, e.localName ?? ""])),
  ].filter((x): x is string => !!x && x.length > 0);
  const clauseHasTime = p.claims.some((c) => c.timeExpressions.length > 0) || words.some((w) => w.needs === "time");
  const clauseHasPlace = p.claims.some((c) => c.entities.some((e) => e.type === "place")) || locNames.some((n) => clause.includes(n));

  // ── Time: the earliest dated appearance outranks a recent upload ──────────
  const times = [asset.captureAt, asset.postedAt, asset.earliestSeen?.time].filter(Boolean);
  const rels = times.map((t) => relationToIncidentDate(t!, incidentDate, tz));
  const provablyOlder = rels.includes("before");
  const sameDayEvidence = rels.includes("same-day") && !provablyOlder;
  const earliest = asset.earliestSeen;

  const dims = {} as Record<Dimension, DimensionResult>;
  const reasons: string[] = [];

  // Location
  const lm = locationMatch(asset, locNames);
  const modelLoc = p.model?.location;
  dims.location = lm.state === "supported" ? dim("supported", lm.note, asset.evidenceIds) : modelLoc?.state === "contradicted" ? dim("contradicted", modelLoc.note) : dim(clauseHasPlace ? "unknown" : "not-required", clauseHasPlace ? lm.note : "Clause names no place.");

  // Subject (what is visibly shown)
  const ms = p.model?.subject;
  dims.subject = ms ? dim(ms.state, ms.note) : dim(asset.title ? "unknown" : "unknown", asset.visibleContent ? `Visible: ${asset.visibleContent}` : "Visible content not yet assessed.");
  if (!ms && lm.state === "supported" && role === "context") dims.subject = dim("supported", `Shows ${asset.title} (named in the asset's own metadata).`, asset.evidenceIds);

  // Clarity
  dims.clarity = p.model?.clarity ? dim(p.model.clarity.state, p.model.clarity.note) : dim("unknown", "Image clarity not assessed by a viewer or model.");

  // Attribution: belongs to the statement, never to the picture.
  const attributed = p.claims.find((c) => c.attribution);
  dims.attribution = attributed ? dim("not-required", `“${attributed.attribution}” is carried by the cited statement, not established by the picture.`) : dim("not-required", "No attributed statement in this clause.");

  const needsCurrent = role === "incident" || depiction;

  if (!needsCurrent) {
    // Context shot: illustrates the place/object; never the event or its time.
    dims.event = dim("not-required", "Context shot: illustrates the place/object, not the event. A persistent file-image label is required.");
    dims.date = dim("not-required", `Archive image (${describeTime(asset.captureAt.value ? asset.captureAt : asset.postedAt)}); the narration's time claim is carried by its source, not by this picture.`);
    dims.action = dim("not-required", "The picture is not presented as showing the action.");
    dims.role = dim("supported", "Used as labelled context.");
  } else {
    // Event identity and date must be evidenced for current-event use.
    const oldWording = provablyOlder ? null : detectOldPictureWording(incidentDate, [asset.description, asset.excerpt].filter(Boolean).join(" ") || null, asset.title);
    if (oldWording) {
      dims.date = dim("contradicted", `${oldWording}: the source itself marks this as an older or stand-in picture, not a picture of this incident.`, asset.evidenceIds);
      dims.event = dim("contradicted", "A picture its own source labels as file, archive or representative cannot show this event.");
    } else if (provablyOlder) {
      const src = earliest && relationToIncidentDate(earliest.time, incidentDate, tz) === "before" ? earliest : null;
      dims.date = dim(
        "contradicted",
        src
          ? `Earliest appearance found: ${describeTime(src.time)} at ${src.url} — before the incident date ${incidentDate}.`
          : `Asset dated ${describeTime(asset.captureAt.value ? asset.captureAt : asset.postedAt)}, before the incident date ${incidentDate}.`,
        asset.evidenceIds,
      );
      dims.event = dim("contradicted", "An image that existed before the incident cannot show it.");
    } else if (sameDayEvidence) {
      dims.date = dim("supported", `Dated ${describeTime(asset.captureAt.value ? asset.captureAt : asset.postedAt)}, same day as the incident (${incidentDate}).`, asset.evidenceIds);
      dims.event = role === "incident" && asset.lane === "incident" ? dim("unknown", "Same-day source; whether it shows this exact event needs a source statement or editor confirmation.") : dim("unknown", "Event identity not established.");
    } else {
      dims.date = dim(incidentDate ? "unknown" : "unknown", incidentDate ? "No dated evidence that this image was captured on the incident date. A recent upload alone cannot verify current capture." : "The incident date is not established.");
      dims.event = dim("unknown", "Event identity not established.");
    }
    if (asset.lane === "context") {
      dims.event = dim(provablyOlder ? "contradicted" : "unknown", "This is a context/archive asset; it was not found as an image of the incident.");
      dims.role = dim("contradicted", depiction ? "The narration presents this picture as showing the event, but it is a context/archive image." : "Context asset proposed for an incident role.");
    } else dims.role = dim("supported", "Found as an incident visual.");
    const ma = p.model?.action;
    dims.action = words.some((w) => w.needs === "action") ? (ma ? dim(ma.state, ma.note) : dim("unknown", "Whether the picture shows the stated action is not established.")) : dim("not-required", "No action asserted.");
  }

  // Required words (hide the image: which words need independent evidence?)
  const requiredWords = words.map((w) => {
    switch (w.needs) {
      case "time":
        return { text: w.text, needs: "time", state: needsCurrent ? dims.date.state : ("not-required" as DimState), note: needsCurrent ? dims.date.note : "Carried by the narration's source; the context image does not claim this time." };
      case "count":
        return { text: w.text, needs: "count", state: "not-required" as DimState, note: depiction ? "A count asserted about the picture must match what is visible; not verified." : "The count belongs to the cited statement. A picture showing fewer items is not a contradiction." };
      case "location":
        return { text: w.text, needs: "location", state: dims.location.state, note: dims.location.note };
      case "attribution":
        return { text: w.text, needs: "attribution", state: "not-required" as DimState, note: dims.attribution.note };
      case "depiction":
        return { text: w.text, needs: "depiction", state: asset.lane === "context" || provablyOlder ? ("contradicted" as DimState) : dims.event.state, note: "The narration claims the picture itself shows this. Every element must be visibly established." };
      case "action":
        return { text: w.text, needs: "action", state: needsCurrent ? dims.action.state : ("not-required" as DimState), note: needsCurrent ? dims.action.note : "The context image does not claim to show this action." };
    }
  });

  // ── Verdict ───────────────────────────────────────────────────────────────
  const contradicted = (Object.entries(dims) as Array<[Dimension, DimensionResult]>).filter(([, d]) => d.state === "contradicted");
  let verdict: PairingDecision["verdict"];
  if (contradicted.length) {
    verdict = "ineligible";
    for (const [k, d] of contradicted) reasons.push(`${k}: ${d.note}`);
  } else if (!needsCurrent) {
    const anchored = dims.location.state === "supported" || dims.subject.state === "supported";
    if (anchored || (!clauseHasPlace && dims.subject.state !== "unknown")) {
      verdict = "eligible";
      reasons.push("Context shot of the named place/object, with a persistent file-image label. It does not claim to show the event.");
    } else {
      verdict = "review";
      reasons.push(clauseHasPlace ? "The asset's metadata does not establish the exact place named in this line." : "What this picture shows has not been established.");
    }
    if (clauseHasTime) reasons.push("Time words in this line are attributed to the story's sources; the image is labelled as a file image so viewers do not read it as current.");
  } else {
    const needed: Dimension[] = ["event", "date", "location"].filter((d) => dims[d as Dimension].state !== "not-required") as Dimension[];
    const unknown = needed.filter((d) => dims[d].state !== "supported");
    if (unknown.length === 0) {
      verdict = "eligible";
      reasons.push("Event, date and location are supported for this exact line.");
    } else {
      verdict = "review";
      reasons.push(`Not yet established: ${unknown.join(", ")}.`);
    }
  }

  const place = incident?.location.name ?? null;
  const requiredLabel = !needsCurrent ? "FILE IMAGE" : null;
  const caption = !needsCurrent
    ? `File image: ${cleanTitle(asset.title)}${place && dims.location.state === "supported" && !cleanTitle(asset.title).toLowerCase().includes(place.toLowerCase()) ? `, ${place}` : ""}${asset.captureAt.value ? ` (${asset.captureAt.value.slice(0, 4)})` : asset.postedAt.value ? ` (${asset.postedAt.value.slice(0, 4)})` : ""}`
    : `${asset.description ?? cleanTitle(asset.title)}${asset.captureAt.value ? `, ${describeTime(asset.captureAt)}` : ""}`;
  const narrowerCaption =
    verdict === "ineligible" && asset.lane === "context" && dims.location.state === "supported"
      ? `File image of ${place ?? cleanTitle(asset.title)}. (Suggested: use as labelled context only; the editor decides whether to revise the line.)`
      : null;

  const silentViewing =
    p.model?.viewerImpression ??
    (asset.lane === "context"
      ? `Without narration a viewer sees ${cleanTitle(asset.title)}. Without a label they could assume it shows the current incident, so a persistent “FILE IMAGE” label is required.`
      : `Without narration a viewer would take this as ${asset.description ?? cleanTitle(asset.title)}${asset.captureAt.value ? ` (${describeTime(asset.captureAt)})` : ""}.`);

  return {
    id: p.id,
    storyId: p.storyId,
    assetId: asset.id,
    sentenceId: p.sentenceId,
    clauseId: p.clauseId,
    revisionId: p.revisionId,
    clauseText: clause,
    role: needsCurrent ? "incident" : "context",
    dims,
    requiredWords,
    silentViewing,
    verdict,
    reasons,
    caption,
    requiredLabel,
    narrowerCaption,
    createdAt: p.now ?? new Date().toISOString(),
    stale: false,
  };
}

export function cleanTitle(t: string): string {
  return t
    .replace(/^File:/i, "")
    .replace(/\.(jpe?g|png|gif|tiff?|webp|svg)$/i, "")
    .replace(/_/g, " ")
    .trim();
}
