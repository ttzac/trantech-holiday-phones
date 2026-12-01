// Applies SQL files in order to a PGlite instance. Shared by the local DB server and tests.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function migrationFiles(root, { seed = true } = {}) {
  const local = join(root, "supabase", "local");
  const migrations = join(root, "supabase", "migrations");
  const files = [join(local, "00_supabase_stub.sql")];
  for (const f of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) files.push(join(migrations, f));
  if (seed) files.push(join(local, "10_dev_seed.sql"));
  return files;
}

export async function applyMigrations(db, root, opts = {}) {
  await db.exec(`create table if not exists public.__local_migrations (name text primary key, applied_at timestamptz default now())`);
  const done = new Set((await db.query(`select name from public.__local_migrations`)).rows.map((r) => r.name));
  const applied = [];
  for (const file of migrationFiles(root, opts)) {
    const name = file.split(/[\\/]/).slice(-2).join("/");
    if (done.has(name)) continue;
    try {
      await db.exec(readFileSync(file, "utf8"));
    } catch (e) {
      throw new Error(`Failed applying ${name}: ${e.message}`);
    }
    await db.query(`insert into public.__local_migrations (name) values ($1)`, [name]);
    applied.push(name);
  }
  return applied;
}
