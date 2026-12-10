import { cookies } from "next/headers";
import { z } from "zod";
import { body, checkPassword, EDITOR_COOKIE, editorCookieValue, handle, HttpError, ok } from "@/lib/server/http";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req, z.object({ password: z.string().min(1).max(200) }));
    if (!checkPassword(b.password)) throw new HttpError(401, "Wrong password");
    (await cookies()).set(EDITOR_COOKIE, editorCookieValue(), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 12 });
    return ok({ ok: true });
  });
}
