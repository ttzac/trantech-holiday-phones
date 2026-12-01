import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { resolve } from "node:path";
import type { TestProject } from "vitest/node";
import { applyMigrations } from "../../scripts/db/migrate.mjs";

/** Starts a throwaway, in-memory Postgres with every migration and the dev seed applied. */
export default async function setup(project: TestProject) {
  const db = await PGlite.create();
  await applyMigrations(db, resolve(import.meta.dirname, "..", ".."), { seed: true });
  const port = 55000 + Math.floor(Math.random() * 1000);
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 50 });
  await server.start();
  project.provide("databaseUrl", `postgres://postgres:postgres@127.0.0.1:${port}/postgres`);
  return async () => {
    await server.stop();
    await db.close();
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}
