"use client";
import { useState } from "react";
import { api } from "@/lib/client/t";
import { Button, Field, inputCls } from "./ui";

export function LoginForm({ next }: { next: string }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        try {
          await api("/api/login", { json: { password: pw } });
          window.location.href = next;
        } catch (x) {
          setErr((x as Error).message);
        }
      }}
    >
      <Field label="Password" htmlFor="pw">
        <input id="pw" type="password" autoComplete="current-password" className={inputCls} value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      {err ? <p role="alert" className="text-sm text-red-fg">{err}</p> : null}
      <Button type="submit">Sign in</Button>
    </form>
  );
}
