import "server-only";
import { cookies } from "next/headers";
import { resolveTag } from "@/lib/domain/languages";
import { uiStrings } from "@/lib/i18n/server";

export async function prefs() {
  const c = await cookies();
  const ui = resolveTag(c.get("sd_ui_lang")?.value)?.script.tag ?? "en";
  const reader = resolveTag(c.get("sd_reader_lang")?.value)?.script.tag ?? null;
  return { uiTag: ui, readerTag: reader, ui: uiStrings(ui) };
}
