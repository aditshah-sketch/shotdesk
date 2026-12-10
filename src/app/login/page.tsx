import { LoginForm } from "@/components/LoginForm";
import { config } from "@/lib/server/config";

export default async function Login(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
  const disabled = config.isHostedProduction() && !config.editorPassword() && !config.openAccess();
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="font-display text-2xl font-bold">Editor sign-in</h1>
      {disabled ? (
        <p className="mt-4 rounded-md bg-red-bg p-3 text-sm text-red-fg">Editor access is disabled on this hosted deployment because no EDITOR_PASSWORD is set. There is no development bypass.</p>
      ) : (
        <LoginForm next={next} />
      )}
    </div>
  );
}
