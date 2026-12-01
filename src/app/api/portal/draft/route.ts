import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { guardJsonPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { resolveSession, saveDraft } from "@/lib/portal/service";

/** Autosave. Saving a draft never submits a request. */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-draft", limit: 240, windowSeconds: 300 });
  if ("error" in g) return g.error;
  try {
    const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
    if (!session) return json({ ok: false, reason: "session" }, 401);
    const result = await saveDraft(session, g.body.draft, Number(g.body.baseVersion ?? -1), { fingerprint: g.fingerprint });
    return json(result, result.ok ? 200 : result.reason === "conflict" ? 409 : 422);
  } catch (e) {
    logError("portal.draft", e);
    return json({ ok: false, reason: "unavailable" }, 503);
  }
}
