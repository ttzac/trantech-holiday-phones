import "server-only";
import postgres from "postgres";
import { env } from "./env";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

declare global {
  var __ttppSql: postgres.Sql | undefined;
}

function createClient(): postgres.Sql {
  const e = env();
  return postgres(e.DATABASE_URL, {
    // Supabase's transaction pooler does not support prepared statements.
    prepare: false,
    // Type parameters from their JS values (Date → timestamptz, boolean, arrays) instead of an extra
    // describe round-trip per query. Predictable across Supabase's pooler and the local embedded DB.
    infer: true,
    // Enum and array types are serialised as text; no type-catalogue lookups mid-statement.
    fetch_types: false,
    // Supabase's pooler (Supavisor < 2.10) can hang on pipelined queries; one at a time is safe.
    max_pipeline: 1,
    query_timeout: 30_000,
    max: e.DATABASE_POOL_MAX,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
    transform: { column: { from: postgres.toCamel } },
    types: {
      // Keep calendar dates as YYYY-MM-DD strings; they are business-local, not instants.
      date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    },
  });
}

export function sql(): postgres.Sql {
  if (!globalThis.__ttppSql) globalThis.__ttppSql = createClient();
  return globalThis.__ttppSql;
}

export type StaffClaims = { sub: string; email: string; aal: "aal2"; role: "authenticated"; session_id?: string };

/**
 * Runs `fn` in a transaction as the Postgres `authenticated` role with the staff member's
 * verified JWT claims. Every query inside is subject to row-level security.
 */
export async function withStaffTx<T>(claims: StaffClaims, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql().begin(async (tx) => {
    // One round trip: claims and role together. set_config('role', …, true) is SET LOCAL ROLE.
    await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true), set_config('role', 'authenticated', true)`;
    return fn(tx);
  }) as Promise<T>;
}

/**
 * Trusted server-side transaction (client portal, scheduled jobs, webhooks). Bypasses RLS, so
 * callers MUST scope every query to the verified invitation/session or job. The actor is recorded
 * by database triggers for status history.
 */
export async function withSystemTx<T>(
  actor: { type: "client" | "system"; id?: string | null },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return sql().begin(async (tx) => {
    await tx`select set_config('app.actor_type', ${actor.type}, true), set_config('app.actor_id', ${actor.id ?? ""}, true)`;
    return fn(tx);
  }) as Promise<T>;
}

/** Sets the reason recorded in status history for transitions in this transaction. */
export async function setStatusReason(tx: Tx, reason: string | null) {
  await tx`select set_config('app.status_reason', ${reason ?? ""}, true)`;
}

export function isPgError(e: unknown, code?: string): e is postgres.PostgresError {
  return typeof e === "object" && e !== null && "code" in e && (code ? (e as { code: string }).code === code : true);
}
