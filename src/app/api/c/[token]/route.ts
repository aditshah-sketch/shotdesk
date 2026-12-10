import { handle, ok } from "@/lib/server/http";
import { submitContribution } from "@/lib/server/services/contributor";

// Public contributor submission (private link). Multipart form; retry-safe via idempotencyKey.
export async function POST(req: Request, ctx: RouteContext<"/api/c/[token]">) {
  return handle(async () => {
    const { token } = await ctx.params;
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > 16 * 1024 * 1024) return ok({ error: "Upload too large (max 15 MB)" }, 413);
    const form = await req.formData();
    const s = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : null);
    const file = form.get("file");
    const f = file && typeof file !== "string" && file.size ? { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) } : null;
    const kind = s("kind") as "upload" | "correction-only" | "decline" | "contact";
    if (!["upload", "correction-only", "decline", "contact"].includes(kind)) return ok({ error: "Choose an option" }, 400);
    const r = submitContribution(token, {
      kind,
      idempotencyKey: s("idempotencyKey") ?? "",
      correction: s("correction"),
      authorship: s("authorship"),
      captureDetails: s("captureDetails"),
      uncertainty: s("uncertainty"),
      thirdParty: s("thirdParty"),
      credit: s("credit"),
      channels: form.getAll("channels").filter((x): x is string => typeof x === "string"),
      geography: s("geography") ?? "all territories",
      expiresAt: s("expiresAt"),
      allowEdits: s("allowEdits") === "on",
      consent: s("consent") === "on",
      consentLanguage: s("consentLanguage") ?? "en",
      file: f,
    });
    return r.ok ? ok(r) : ok({ error: r.error }, 400);
  });
}
