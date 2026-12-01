// Local development database without Docker: embedded Postgres (PGlite) exposed on a TCP port.
// Usage: node scripts/db/local-server.mjs [--reset] [--port 54329] [--dir .local/pgdata]
// Then set DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { rmSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { applyMigrations } from "./migrate.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const root = resolve(import.meta.dirname, "..", "..");
const dir = resolve(root, opt("--dir", ".local/pgdata"));
const port = Number(opt("--port", "54329"));
const memory = args.includes("--memory");

if (args.includes("--reset") && !memory) rmSync(dir, { recursive: true, force: true });
if (!memory) mkdirSync(dir, { recursive: true });

const db = await PGlite.create(memory ? undefined : dir);
const applied = await applyMigrations(db, root, { seed: !args.includes("--no-seed") });
console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Database up to date.");

const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 50 });
await server.start();
console.log(`Local Postgres ready on postgres://postgres:postgres@127.0.0.1:${port}/postgres`);

const stop = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
