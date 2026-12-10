import { redirect } from "next/navigation";
import { isEditor } from "@/lib/server/http";
import { CheckVisualForm } from "@/components/CheckVisualForm";

export const metadata = { title: "Test a visual · ShotDesk" };

export default async function CheckPage() {
  if (!(await isEditor())) redirect("/login?next=/check");
  return (
    <div className="mx-auto max-w-3xl px-4 py-8" lang="en" dir="ltr">
      <h1 className="font-display text-3xl font-bold tracking-tight">Test a visual</h1>
      <p className="mt-2 text-ink-2">
        Paste a link to a news page, a Wikimedia Commons file or a social post. ShotDesk runs the same rights, date and authenticity checks it uses on search results, and says why. Nothing is downloaded or saved.
      </p>
      <CheckVisualForm />
    </div>
  );
}
