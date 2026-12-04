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

/**
 * Binary counterpart of guardJsonPost for audio uploads: same-origin only (CSRF), a declared audio
 * content type, a rate limit, and a hard byte cap checked against both the header and the real body.
 * The declared type is only a first filter; callers must still identify the bytes themselves.
 */
export async function guardBinaryPost(req: NextRequest, opts: { bucket: string; limit: number; windowSeconds: number; maxBytes: number; contentTypePrefix: string }) {
  const origin = req.headers.get("origin");
  const allowed = new Set([new URL(env().APP_BASE_URL).origin, req.nextUrl.origin]);
  if (!origin || !allowed.has(origin)) return { error: json({ error: "forbidden" }, 403) } as const;
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith(opts.contentTypePrefix)) return { error: json({ error: "unsupported" }, 415) } as const;
  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > opts.maxBytes) return { error: json({ error: "too_large" }, 413) } as const;

  const fp = fingerprint(clientIp(req.headers), req.headers.get("user-agent"));
  if (!(await rateLimit(`${opts.bucket}:${fp}`, opts.limit, opts.windowSeconds))) {
    return { error: json({ error: "rate_limited" }, 429) } as const;
  }
  const data = new Uint8Array(await req.arrayBuffer());
  if (data.byteLength > opts.maxBytes) return { error: json({ error: "too_large" }, 413) } as const;
  return { data, fingerprint: fp } as const;
}

/** Serves bytes with Range support (Safari will not play audio without 206 responses). */
export function audioResponse(data: Buffer, contentType: string, range: string | null, disposition: string) {
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Content-Disposition": disposition,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  };
  const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, data.length - Number(m[2]));
    let end = m[1] && m[2] ? Number(m[2]) : data.length - 1;
    end = Math.min(end, data.length - 1);
    if (start > end || start >= data.length) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${data.length}` } });
    start = Math.max(0, start);
    return new Response(new Uint8Array(data.subarray(start, end + 1)), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${data.length}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(new Uint8Array(data), { status: 200, headers: { ...headers, "Content-Length": String(data.length) } });
}
