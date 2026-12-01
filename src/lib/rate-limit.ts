import "server-only";
import { sql } from "./db";

/**
 * Fixed-window rate limiter backed by Postgres so it holds across serverless instances.
 * Returns true when the request is allowed.
 */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
  const [row] = await sql()<{ hits: number }[]>`
    insert into app.rate_limits (bucket, window_start, hits)
    values (${bucket}, to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}) * ${windowSeconds}), 1)
    on conflict (bucket, window_start) do update set hits = app.rate_limits.hits + 1
    returning hits`;
  return row.hits <= limit;
}

export function clientIp(headers: Headers): string | null {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return headers.get("x-real-ip");
}
