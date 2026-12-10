// Client-side translator over a dictionary passed down from the server.
export type Dict = Record<string, string>;
export function makeT(dict: Dict) {
  return (key: string, vars?: Record<string, string | number>) => {
    let s = dict[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}
export type T = ReturnType<typeof makeT>;

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    method: init?.method ?? (init?.json !== undefined ? "POST" : "GET"),
    headers: init?.json !== undefined ? { "content-type": "application/json", ...(init?.headers ?? {}) } : init?.headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; issues?: string[] };
  if (!res.ok) throw new Error(data.error ? `${data.error}${data.issues ? ` (${data.issues.join("; ")})` : ""}` : `HTTP ${res.status}`);
  return data;
}

export function setPref(name: "sd_reader_lang" | "sd_ui_lang", tag: string) {
  try {
    localStorage.setItem(name, tag);
  } catch {
    /* storage may be disabled */
  }
  document.cookie = `${name}=${encodeURIComponent(tag)}; path=/; max-age=31536000; samesite=lax`;
}
