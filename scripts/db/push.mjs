// Applies supabase/migrations/*.sql to a real Postgres (Supabase), once each, in order.
// Records them in supabase_migrations.schema_migrations, the same table the Supabase CLI uses,
// so `supabase db push` and this script stay interchangeable.
//   node --env-file=.env.local scripts/db/push.mjs            (uses MIGRATE_DATABASE_URL, else POSTGRES_URL_NON_POOLING)
// Never applies supabase/local (the Supabase stub and fictional seed data).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

const url = process.env.MIGRATE_DATABASE_URL ?? process.env.POSTGRES_URL_NON_POOLING;
if (!url) {
  console.error("Set MIGRATE_DATABASE_URL (a direct or session-mode connection string).");
  process.exit(1);
}
const dir = join(process.cwd(), "supabase", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {}, ssl: "require" });
try {
  await sql`create schema if not exists supabase_migrations`;
  await sql`create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text)`;
  const done = new Set((await sql`select version from supabase_migrations.schema_migrations`).map((r) => r.version));
  let applied = 0;
  for (const f of files) {
    const [version, ...rest] = f.replace(/\.sql$/, "").split("_");
    if (done.has(version)) continue;
    const text = readFileSync(join(dir, f), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(text);
      await tx`insert into supabase_migrations.schema_migrations (version, name, statements) values (${version}, ${rest.join("_")}, ${[text]})`;
    });
    console.log("applied", f);
    applied++;
  }
  console.log(applied ? `Done: ${applied} migration(s) applied.` : "Database already up to date.");
} catch (e) {
  console.error("Migration failed:", e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
