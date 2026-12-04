import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { guardJsonPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { discardGreetingAudio, resolveSession } from "@/lib/portal/service";

/** Discards a recording the client no longer wants. Recordings in a submitted request are kept. */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-greeting-audio-remove", limit: 60, windowSeconds: 600 });
  if ("error" in g) return g.error;
  try {
    const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
    if (!session) return json({ ok: false, reason: "session" }, 401);
    const id = typeof g.body.id === "string" ? g.body.id : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, reason: "invalid" }, 422);
    return json(await discardGreetingAudio(session, id));
  } catch (e) {
    logError("portal.greeting-audio.remove", e);
    return json({ ok: false, reason: "unavailable" }, 503);
  }
}
