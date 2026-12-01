import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { fingerprint } from "./crypto";
import { env } from "./env";
import { clientIp, rateLimit } from "./rate-limit";

export const PORTAL_SESSION_COOKIE = "ttpp_portal";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/**
 * Guards every state-changing JSON endpoint: same-origin only (CSRF), JSON only, bounded body size,
 * and a per-fingerprint rate limit backed by Postgres.
 */
export async function guardJsonPost(req: NextRequest, opts: { bucket: string; limit: number; windowSeconds: number; maxBytes?: number }) {
  const origin = req.headers.get("origin");
  const allowed = new Set([new URL(env().APP_BASE_URL).origin, req.nextUrl.origin]);
  if (!origin || !allowed.has(origin)) return { error: json({ error: "forbidden" }, 403) } as const;
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return { error: json({ error: "unsupported" }, 415) } as const;

  const fp = fingerprint(clientIp(req.headers), req.headers.get("user-agent"));
  if (!(await rateLimit(`${opts.bucket}:${fp}`, opts.limit, opts.windowSeconds))) {
    return { error: json({ error: "rate_limited" }, 429) } as const;
  }
  const text = await req.text();
  if (text.length > (opts.maxBytes ?? 64_000)) return { error: json({ error: "too_large" }, 413) } as const;
  try {
    return { body: JSON.parse(text) as Record<string, unknown>, fingerprint: fp } as const;
  } catch {
    return { error: json({ error: "bad_json" }, 400) } as const;
  }
}

/** Logs an operational error without request bodies, tokens or personal details. */
export function logError(scope: string, e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  const code = typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : undefined;
  console.error(JSON.stringify({ level: "error", scope, message: message.replace(/[A-Za-z0-9_-]{43}/g, "[redacted]").slice(0, 500), code }));
}
