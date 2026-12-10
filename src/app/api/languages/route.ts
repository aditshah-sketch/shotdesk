import { z } from "zod";
import { body, handle, ok } from "@/lib/server/http";
import { requestLanguage } from "@/lib/server/services/editions";
import { capabilities } from "@/lib/i18n/server";
import { list } from "@/lib/server/db";

export async function GET() {
  return handle(async () => {
    const reviewed = new Set(list<{ tag: string }>("language_editions", { status: "reviewed" }).map((e) => e.data.tag));
    return ok({ ...capabilities(reviewed), requests: list<{ name: string; requestedAt: string }>("language_requests", {}).map((r) => r.data) });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req, z.object({ name: z.string().min(2).max(80), note: z.string().max(300).nullable().optional() }));
    requestLanguage(b.name, b.note ?? null);
    return ok({ requested: true }, 201);
  });
}
