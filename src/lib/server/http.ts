import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { config } from "./config";
import { ConflictError } from "./services/story";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function ok(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof ConflictError) return Response.json({ error: e.message }, { status: 409 });
    if (e instanceof z.ZodError) return Response.json({ error: "Invalid request", issues: e.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });
    const msg = (e as Error).message ?? "Unexpected error";
    // Redacted log: never print request bodies, tokens or keys.
    console.error("[shotdesk]", msg.replace(/[A-Za-z0-9_-]{32,}/g, "[redacted]"));
    return Response.json({ error: msg }, { status: /not found/i.test(msg) ? 404 : 400 });
  }
}

export async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON");
  }
  return schema.parse(raw);
}

// ── Editor access ────────────────────────────────────────────────────────
// Local demo: no password configured → editor routes open on this machine.
// Hosted production: a password is REQUIRED; there is no development bypass.

const COOKIE = "sd_editor";
function sign(v: string): string {
  return createHmac("sha256", `shotdesk:${config.editorPassword()}`).update(v).digest("base64url");
}

export function editorCookieValue(): string {
  const v = `editor.${Date.now()}`;
  return `${v}.${sign(v)}`;
}

export function checkPassword(pw: string): boolean {
  const expected = config.editorPassword();
  if (!expected) return false;
  const a = Buffer.from(pw);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function isEditor(): Promise<boolean> {
  const pw = config.editorPassword();
  // No password: open locally, and on a hosted deployment only when the owner
  // has explicitly chosen open access (SHOTDESK_OPEN_ACCESS=1).
  if (!pw) return !config.isHostedProduction() || config.openAccess();
  const c = (await cookies()).get(COOKIE)?.value;
  if (!c) return false;
  const i = c.lastIndexOf(".");
  const v = c.slice(0, i);
  const sig = c.slice(i + 1);
  const exp = sign(v);
  return sig.length === exp.length && timingSafeEqual(Buffer.from(sig), Buffer.from(exp));
}

export async function requireEditor(): Promise<string> {
  if (!(await isEditor())) throw new HttpError(401, config.isHostedProduction() && !config.editorPassword() ? "Editor access is disabled: set EDITOR_PASSWORD for hosted deployments." : "Editor sign-in required.");
  return "editor";
}

export const EDITOR_COOKIE = COOKIE;
