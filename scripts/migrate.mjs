import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const url = ["DATABASE_URL", "POSTGRES_URL", "POSTGRES_PRISMA_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING"]
  .map((name) => process.env[name]?.trim() ?? "")
  .find((value) => value !== "") ?? "";
const files = (await readdir("migrations").catch(() => []))
  .filter((f) => f.endsWith(".sql"))
  .sort();
if (url === "" || files.length === 0) {
  console.log("migrate: nothing to do");
  process.exit(0);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || url });
await client.connect();
try {
  const registry = await client.query("select to_regclass('schema_migrations') as table_name");
  if (registry.rows[0]?.table_name) {
    const done = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
    if (files.every((file) => done.has(file))) {
      console.log("migrate: all current migrations already applied");
    } else {
      await applyPending(done);
    }
  } else {
    await applyPending(new Set());
  }

  async function applyPending(applied) {
    await client.query("set lock_timeout = '60s'");
    await client.query("select pg_advisory_lock(7272741)");
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
    for (const file of files.filter((f) => !done.has(f))) {
      await client.query("begin");
      try {
        await client.query(await readFile(`migrations/${file}`, "utf8"));
        await client.query("insert into schema_migrations (name) values ($1)", [file]);
        await client.query("commit");
        console.log(`migrate: applied ${file}`);
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  }
} finally {
  await client.end();
}
