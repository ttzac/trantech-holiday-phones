import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { guardJsonPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { confirmVerification } from "@/lib/portal/verification";

/** Step 2: the emailed code. A correct code is the only way a portal session is ever created. */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-verify-confirm", limit: 20, windowSeconds: 900, maxBytes: 2000 });
  if ("error" in g) return g.error;
  try {
    const r = await confirmVerification(String(g.body.token ?? ""), g.body.challengeId, g.body.code, { fingerprint: g.fingerprint });
    if (!r.ok) {
      return json({ ok: false, reason: r.reason, ...(r.reason === "state" ? { state: r.state } : {}), ...(r.reason === "wrong" ? { attemptsLeft: r.attemptsLeft } : {}) }, 400);
    }
    (await cookies()).set(PORTAL_SESSION_COOKIE, r.sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: r.maxAge,
    });
    return json({ ok: true });
  } catch (e) {
    logError("portal.verify.confirm", e);
    return json({ error: "unavailable" }, 503);
  }
}
