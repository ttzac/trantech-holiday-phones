import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { guardJsonPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { endSession, startSession } from "@/lib/portal/service";

/** Exchanges an invitation token for a scoped, HttpOnly session after an explicit click. */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-session", limit: 15, windowSeconds: 300, maxBytes: 2000 });
  if ("error" in g) return g.error;
  try {
    const result = await startSession(String(g.body.token ?? ""), { fingerprint: g.fingerprint });
    if (!result.ok) return json({ ok: false, state: result.state }, 400);
    (await cookies()).set(PORTAL_SESSION_COOKIE, result.sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: result.maxAge,
    });
    return json({ ok: true });
  } catch (e) {
    logError("portal.session", e);
    return json({ error: "unavailable" }, 503);
  }
}

/** Signs the client out of this device. */
export async function DELETE(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return json({ error: "forbidden" }, 403);
  const store = await cookies();
  await endSession(store.get(PORTAL_SESSION_COOKIE)?.value);
  store.delete(PORTAL_SESSION_COOKIE);
  return json({ ok: true });
}
