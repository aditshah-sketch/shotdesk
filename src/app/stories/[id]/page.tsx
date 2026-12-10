import { notFound, redirect } from "next/navigation";
import { Workspace } from "@/components/workspace/Workspace";
import { isEditor } from "@/lib/server/http";
import { storyView } from "@/lib/server/services/view";
import { prefs } from "@/lib/server/prefs";

export default async function StoryPage(props: PageProps<"/stories/[id]">) {
  const { id } = await props.params;
  if (!(await isEditor())) redirect(`/login?next=/stories/${id}`);
  const v = storyView(id);
  if (!v) notFound();
  const p = await prefs();
  return <Workspace initial={v} dict={p.ui.dict} />;
}
