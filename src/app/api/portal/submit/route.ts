import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { dispatchOutboxSoon } from "@/lib/email/dispatch";
import { guardJsonPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { resolveSession, submitRequest } from "@/lib/portal/service";

/** Explicit, idempotent submission. Only this endpoint can mark a request as submitted. */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-submit", limit: 20, windowSeconds: 300 });
  if ("error" in g) return g.error;
  const key = z.string().uuid().safeParse(g.body.idempotencyKey);
  if (!key.success) return json({ ok: false, reason: "invalid", issues: [] }, 400);
  try {
    const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
    if (!session) return json({ ok: false, reason: "session" }, 401);
    const result = await submitRequest(session, g.body.draft, key.data, { fingerprint: g.fingerprint });
    if (result.ok && !result.duplicate) dispatchOutboxSoon();
    return json(result, result.ok ? 200 : result.reason === "invalid" ? 422 : 409);
  } catch (e) {
    logError("portal.submit", e);
    return json({ ok: false, reason: "unavailable" }, 503);
  }
}
