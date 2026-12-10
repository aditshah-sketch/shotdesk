import { capabilitySummary } from "@/lib/server/config";
import { db } from "@/lib/server/db";

export async function GET() {
  db();
  return Response.json({ ok: true, capabilities: capabilitySummary() }, { headers: { "cache-control": "no-store" } });
}
