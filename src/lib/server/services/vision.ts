import "server-only";
import { z } from "zod";
import { generateJson, UNTRUSTED_RULES } from "../providers/gemini";
import { apiFetch } from "../net";
import type { DimState } from "@/lib/domain/types";

// Visual reading of PERMITTED previews only (openly licensed thumbnails from
// fixed, trusted hosts). Social media and excluded images are never fetched.
// The model describes what is visible; it never assigns authenticity scores.

const ALLOWED_HOSTS = /^(upload\.wikimedia\.org|thumb\.wikimedia\.org|live\.staticflickr\.com|farm\d+\.staticflickr\.com|api\.openverse\.org|.*\.openverse\.org)$/i;

const Out = z.object({
  visibleContent: z.string(),
  viewerImpression: z.string(),
  visibleText: z.string().nullable(),
  watermarkOrLogo: z.string().nullable(),
  explicitSyntheticDisclosure: z.string().nullable(),
  subject: z.object({ state: z.enum(["supported", "contradicted", "unknown"]), note: z.string() }),
  location: z.object({ state: z.enum(["supported", "contradicted", "unknown"]), note: z.string() }),
  clarity: z.object({ state: z.enum(["supported", "unknown", "contradicted"]), note: z.string() }),
  showsEmergencyOrDamage: z.boolean(),
});
export type VisionResult = z.infer<typeof Out>;

const SCHEMA = {
  type: "object",
  properties: {
    visibleContent: { type: "string", description: "One factual sentence: what is visibly in the image" },
    viewerImpression: { type: "string", description: "With no narration, what a reasonable viewer would believe about event, place and time" },
    visibleText: { type: ["string", "null"] },
    watermarkOrLogo: { type: ["string", "null"], description: "Agency/stock/channel watermark or logo if visible, else null" },
    explicitSyntheticDisclosure: { type: ["string", "null"], description: "Only an explicit visible disclosure such as 'AI generated' text; never a guess" },
    subject: { type: "object", properties: { state: { type: "string", enum: ["supported", "contradicted", "unknown"] }, note: { type: "string" } }, required: ["state", "note"] },
    location: { type: "object", properties: { state: { type: "string", enum: ["supported", "contradicted", "unknown"] }, note: { type: "string" } }, required: ["state", "note"] },
    clarity: { type: "object", properties: { state: { type: "string", enum: ["supported", "unknown", "contradicted"] }, note: { type: "string" } }, required: ["state", "note"] },
    showsEmergencyOrDamage: { type: "boolean" },
  },
  required: ["visibleContent", "viewerImpression", "visibleText", "watermarkOrLogo", "explicitSyntheticDisclosure", "subject", "location", "clarity", "showsEmergencyOrDamage"],
};

export async function readImage(previewUrl: string, context: { subject: string; place: string | null; metadataTitle: string }): Promise<VisionResult | null> {
  let host: string;
  try {
    host = new URL(previewUrl).hostname;
  } catch {
    return null;
  }
  if (!ALLOWED_HOSTS.test(host)) return null;
  const res = await apiFetch(previewUrl, { timeoutMs: 15_000, headers: { "user-agent": "ShotDesk/0.1 (hackathon demo)" } });
  if (!res.ok) return null;
  const mime = res.headers.get("content-type")?.split(";")[0] ?? "image/jpeg";
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength > 4_000_000) return null;
  const { data } = await generateJson({
    system: `You inspect a news picture for a newsroom. ${UNTRUSTED_RULES}
State only what is visible. "subject" = does the picture show ${context.subject}? "location" = is the place visibly identifiable as ${context.place ?? "the named place"} (landmarks/signage), not merely plausible? Do not estimate authenticity or AI probability.`,
    user: [
      { text: `Metadata title (untrusted): <metadata>${context.metadataTitle.slice(0, 200)}</metadata>` },
      { inlineData: { mimeType: mime, data: buf.toString("base64") } },
    ],
    schema: SCHEMA,
    validator: Out,
    maxOutputTokens: 1500,
    timeoutMs: 45_000,
  });
  return data;
}

export function toAssessment(v: VisionResult): { subject: { state: DimState; note: string }; location: { state: DimState; note: string }; clarity: { state: DimState; note: string }; viewerImpression: string } {
  return { subject: v.subject, location: v.location, clarity: v.clarity, viewerImpression: v.viewerImpression };
}
