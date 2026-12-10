import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Worker, MessageChannel, receiveMessageOnPort } from "node:worker_threads";

// SQLite (node:sqlite, no native addon) on a persistent local disk. Each
// entity is a row with indexed key columns plus a JSON document. Migrations are
// versioned and applied on first connection. Single-instance by design — see
// README "Deployment" for the supported configuration.

// On Vercel the deployment is read-only; only /tmp is writable, and it lasts
// only as long as the function instance (demo-grade storage, see README).
export const DATA_DIR = path.resolve(process.cwd(), process.env.SHOTDESK_DATA_DIR || (process.env.VERCEL ? "/tmp/shotdesk" : ".data"));
export const UPLOAD_DIR = path.join(DATA_DIR, "private-uploads");

export const TABLES = [
  "stories",
  "script_revisions",
  "sentences",
  "incidents",
  "taxonomy_assignments",
  "claims",
  "search_runs",
  "provider_runs",
  "source_evidence",
  "assets",
  "rights_decisions",
  "pairing_decisions",
  "editorial_approvals",
  "assignments",
  "contributor_grants",
  "language_editions",
  "translated_claims",
  "export_manifests",
  "language_requests",
  "translation_requests",
  "reader_prefs",
  "audit_log",
  "search_cache",
  "shot_choices",
] as const;
export type Table = (typeof TABLES)[number] | "private_uploads";

const MIGRATIONS: string[] = [
  // 1 — core document tables
  TABLES.map(
    (t) => `CREATE TABLE IF NOT EXISTS ${t} (
      id TEXT PRIMARY KEY,
      story_id TEXT,
      parent_id TEXT,
      key TEXT,
      status TEXT,
      mode TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ${t}_story ON ${t}(story_id);
    CREATE INDEX IF NOT EXISTS ${t}_parent ON ${t}(parent_id);
    CREATE INDEX IF NOT EXISTS ${t}_key ON ${t}(key);`,
  ).join("\n"),
  // 2 — uniqueness for idempotency and tokens
  `CREATE UNIQUE INDEX IF NOT EXISTS grants_idem ON contributor_grants(key);
   CREATE UNIQUE INDEX IF NOT EXISTS assignments_token ON assignments(key) WHERE key IS NOT NULL;
   CREATE UNIQUE INDEX IF NOT EXISTS editions_story_tag ON language_editions(story_id, key);`,
  // 3 — private contributor uploads kept in the database (shared across hosted instances)
  `CREATE TABLE IF NOT EXISTS private_uploads (
      id TEXT PRIMARY KEY, story_id TEXT, parent_id TEXT, key TEXT, status TEXT, mode TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, data TEXT NOT NULL
    );`,
];

// ── Backends ────────────────────────────────────────────────────────────────
// Local: node:sqlite on disk. Hosted (DATABASE_URL set, e.g. Vercel + Neon):
// Postgres, reached through a worker thread so the store keeps the same
// synchronous API (the caller blocks on Atomics.wait until the worker answers;
// the same technique as synckit). One connection per instance; calls are
// serialised, which also makes tx() safe.

interface Backend {
  kind: "sqlite" | "postgres";
  exec(sql: string): void;
  all(sql: string, params?: Array<string | null>): RawRow[];
  run(sql: string, params?: Array<string | null>): void;
}

type G = typeof globalThis & { __shotdeskDb?: Backend };

function sqliteBackend(): Backend {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const d = new DatabaseSync(path.join(DATA_DIR, "shotdesk.sqlite"));
  d.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
  return {
    kind: "sqlite",
    exec: (sql) => d.exec(sql),
    all: (sql, params = []) => d.prepare(sql).all(...params) as unknown as RawRow[],
    run: (sql, params = []) => void d.prepare(sql).run(...params),
  };
}

const PG_WORKER = `
const { workerData } = require("node:worker_threads");
const path = require("node:path");
let pg;
try { pg = require("pg"); } catch { pg = require(path.join(process.cwd(), "node_modules", "pg")); }
const { port, flag, url } = workerData;
const done = (msg) => { port.postMessage(msg); Atomics.store(flag, 0, 1); Atomics.notify(flag, 0); };
let client = null;
async function connect() {
  if (client) return client;
  const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: true }, connectionTimeoutMillis: 20000, statement_timeout: 30000 });
  c.on("error", () => { client = null; });
  await c.connect();
  client = c;
  return c;
}
process.on("uncaughtException", (e) => done({ error: String((e && e.message) || e) }));
port.on("message", async ({ seq, sql, params }) => {
  try {
    const c = await connect();
    const r = params ? await c.query(sql, params) : await c.query(sql);
    const rows = Array.isArray(r) ? (r[r.length - 1].rows || []) : (r.rows || []);
    done({ seq, rows });
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (client && /terminat|ECONNRESET|Connection/i.test(msg)) { try { client.end(); } catch {} client = null; }
    done({ seq, error: msg });
  }
});
`;

function postgresBackend(url: string): Backend {
  const clean = new URL(url);
  clean.searchParams.delete("channel_binding");
  clean.searchParams.delete("sslmode");
  const flag = new Int32Array(new SharedArrayBuffer(4));
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(PG_WORKER, { eval: true, workerData: { port: port2, flag, url: clean.toString() }, transferList: [port2] });
  worker.unref();
  let seq = 0;
  const call = (sql: string, params?: Array<string | null>): RawRow[] => {
    let n = 0;
    const text = params ? sql.replace(/\?/g, () => `$${++n}`) : sql;
    const id = ++seq;
    // Drop any late answer from an earlier call that timed out.
    while (receiveMessageOnPort(port1)) {}
    port1.postMessage({ seq: id, sql: text, params: params ?? null });
    const deadline = Date.now() + 45_000;
    for (;;) {
      // Clear the flag, then look for an answer before sleeping, so an answer
      // that lands between the two is never missed.
      Atomics.store(flag, 0, 0);
      const m = receiveMessageOnPort(port1)?.message as { seq?: number; rows?: RawRow[]; error?: string } | undefined;
      if (m) {
        if (m.seq !== id) continue; // a stale answer from a timed-out call
        if (m.error) throw new Error(m.error);
        return m.rows ?? [];
      }
      const left = deadline - Date.now();
      if (left <= 0 || Atomics.wait(flag, 0, 0, left) === "timed-out") {
        // Replace the worker (and its connection) on the next call.
        void worker.terminate();
        (globalThis as G).__shotdeskDb = undefined;
        throw new Error("Database did not answer within 45 s");
      }
    }
  };
  return { kind: "postgres", exec: (sql) => void call(sql), all: (sql, p = []) => call(sql, p), run: (sql, p = []) => void call(sql, p) };
}

export function db(): Backend {
  const g = globalThis as G;
  if (g.__shotdeskDb) return g.__shotdeskDb;
  const url = process.env.DATABASE_URL;
  const d = url ? postgresBackend(url) : sqliteBackend();
  d.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  const applied = new Set(d.all("SELECT version FROM schema_migrations").map((r) => Number((r as unknown as { version: number }).version)));
  MIGRATIONS.forEach((sql, i) => {
    const v = i + 1;
    if (applied.has(v)) return;
    d.exec("BEGIN");
    try {
      if (d.kind === "postgres") d.exec("SELECT pg_advisory_xact_lock(7342)");
      d.exec(sql);
      d.run(
        d.kind === "postgres" ? "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?) ON CONFLICT DO NOTHING" : "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
        [String(v), new Date().toISOString()],
      );
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
  });
  g.__shotdeskDb = d;
  return d;
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export interface RowMeta {
  story_id?: string | null;
  parent_id?: string | null;
  key?: string | null;
  status?: string | null;
  mode?: string | null;
}

interface RawRow {
  id: string;
  story_id: string | null;
  parent_id: string | null;
  key: string | null;
  status: string | null;
  mode: string | null;
  created_at: string;
  updated_at: string;
  data: string;
}

export interface Doc<T> {
  id: string;
  meta: Required<RowMeta>;
  createdAt: string;
  updatedAt: string;
  data: T;
}

function toDoc<T>(r: RawRow): Doc<T> {
  return {
    id: r.id,
    meta: { story_id: r.story_id, parent_id: r.parent_id, key: r.key, status: r.status, mode: r.mode },
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    data: JSON.parse(r.data) as T,
  };
}

export function insert<T>(table: Table, id: string, data: T, meta: RowMeta = {}): Doc<T> {
  const now = new Date().toISOString();
  db().run(`INSERT INTO ${table} (id, story_id, parent_id, key, status, mode, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
    id, meta.story_id ?? null, meta.parent_id ?? null, meta.key ?? null, meta.status ?? null, meta.mode ?? null, now, now, JSON.stringify(data),
  ]);
  return get<T>(table, id)!;
}

export function upsert<T>(table: Table, id: string, data: T, meta: RowMeta = {}): Doc<T> {
  if (get(table, id)) return update<T>(table, id, data, meta);
  return insert(table, id, data, meta);
}

export function update<T>(table: Table, id: string, data: T, meta: RowMeta = {}): Doc<T> {
  const now = new Date().toISOString();
  const sets = ["data = ?", "updated_at = ?"];
  const vals: Array<string | null> = [JSON.stringify(data), now];
  for (const k of ["story_id", "parent_id", "key", "status", "mode"] as const) {
    if (k in meta) {
      sets.push(`${k} = ?`);
      vals.push(meta[k] ?? null);
    }
  }
  db().run(`UPDATE ${table} SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
  return get<T>(table, id)!;
}

export function get<T>(table: Table, id: string): Doc<T> | null {
  const r = db().all(`SELECT * FROM ${table} WHERE id = ?`, [id])[0];
  return r ? toDoc<T>(r) : null;
}

export function list<T>(table: Table, where: Partial<Record<keyof RowMeta, string | null>> = {}, order = "created_at ASC"): Doc<T>[] {
  const keys = Object.keys(where) as Array<keyof RowMeta>;
  const sql = `SELECT * FROM ${table}${keys.length ? " WHERE " + keys.map((k) => (where[k] === null ? `${k} IS NULL` : `${k} = ?`)).join(" AND ") : ""} ORDER BY ${order}`;
  const vals = keys.filter((k) => where[k] !== null).map((k) => where[k] as string);
  return db().all(sql, vals).map((r) => toDoc<T>(r));
}

export function findOne<T>(table: Table, where: Partial<Record<keyof RowMeta, string | null>>): Doc<T> | null {
  return list<T>(table, where)[0] ?? null;
}

export function remove(table: Table, id: string): void {
  db().run(`DELETE FROM ${table} WHERE id = ?`, [id]);
}

/** Run fn inside an IMMEDIATE transaction (serialises writers; safe for retries). */
export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec(d.kind === "sqlite" ? "BEGIN IMMEDIATE" : "BEGIN");
  try {
    const r = fn();
    d.exec("COMMIT");
    return r;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

export function audit(storyId: string | null, action: string, detail: Record<string, unknown>): void {
  insert("audit_log", newId("aud"), { action, ...detail }, { story_id: storyId, key: action });
}
