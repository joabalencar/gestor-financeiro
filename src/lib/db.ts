import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";

const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const cache = globalThis as unknown as { dbPool?: pg.Pool; dbLocal?: Promise<PGlite> };

function connectionString(): string {
  for (const name of [
    "DATABASE_URL",
    "POSTGRES_URL",
    "POSTGRES_PRISMA_URL",
    "DATABASE_URL_UNPOOLED",
    "POSTGRES_URL_NON_POOLING",
  ]) {
    const value = process.env[name]?.trim() ?? "";
    if (value) return value;
  }
  return "";
}

export function isPublishedApp(): boolean {
  return published;
}

type Query = <T>(text: string, params: unknown[]) => Promise<T[]>;
const transactionQuery = new AsyncLocalStorage<Query>();

async function database() {
  const databaseUrl = connectionString();
  if (databaseUrl !== "") {
    const local = /localhost|127\.0\.0\.1/.test(databaseUrl);
    cache.dbPool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 5,
      ssl: local ? undefined : { rejectUnauthorized: false },
    });
    return cache.dbPool;
  }
  if (published && !buildingLocal()) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.dbLocal ??= startLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

let localQueue = Promise.resolve();

function enqueueLocal<T>(run: () => Promise<T>): Promise<T> {
  const next = localQueue.then(run, run);
  localQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const query = transactionQuery.getStore();
  if (query) return query<T>(text, params);
  const db = await database();
  if (db instanceof pg.Pool) return (await db.query(text, params)).rows as T[];
  return enqueueLocal(async () => (await db.query<T>(text, params)).rows);
}

// Keep every helper within an operation on the same connection, including PGlite.
export async function transaction<T>(run: () => Promise<T>): Promise<T> {
  if (transactionQuery.getStore()) return run();
  const db = await database();
  if (!(db instanceof pg.Pool)) {
    return db.transaction((tx) =>
      transactionQuery.run(
        async <R>(text: string, params: unknown[]) => (await tx.query<R>(text, params)).rows,
        run,
      ),
    );
  }
  const client = await db.connect();
  try {
    await client.query("begin");
    const result = await transactionQuery.run(
      async <R>(text: string, params: unknown[]) => (await client.query(text, params)).rows as R[],
      run,
    );
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export function withBookLock<T>(scope: { owner: string; stage: string }, run: () => Promise<T>) {
  return transaction(async () => {
    const args = [scope.owner, scope.stage];
    await sql("insert into ledger_flags (owner,stage) values ($1,$2) on conflict do nothing", args);
    await sql("select owner from ledger_flags where owner=$1 and stage=$2 for update", args);
    return run();
  });
}

function buildingLocal() {
  return process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
}

async function startLocal(): Promise<PGlite> {
  const dataDir = buildingLocal() ? undefined : process.env.VERCEL ? "/tmp/gestor-pglite" : ".pglite";
  const db = new PGlite(dataDir);
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
