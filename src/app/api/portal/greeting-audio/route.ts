import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { GREETING_AUDIO_MAX_BYTES } from "@/lib/portal/audio";
import { audioResponse, guardBinaryPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { readGreetingAudio, resolveSession, storeGreetingAudio } from "@/lib/portal/service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Uploads a recorded or chosen audio greeting. Never changes the request's status. */
export async function POST(req: NextRequest) {
  const g = await guardBinaryPost(req, { bucket: "portal-greeting-audio", limit: 20, windowSeconds: 600, maxBytes: GREETING_AUDIO_MAX_BYTES, contentTypePrefix: "audio/" });
  if ("error" in g) return g.error;
  try {
    const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
    if (!session) return json({ ok: false, reason: "session" }, 401);
    const duration = Number(req.headers.get("x-audio-duration-ms"));
    const result = await storeGreetingAudio(session, {
      data: g.data,
      durationMs: req.headers.get("x-audio-duration-ms") && Number.isFinite(duration) ? duration : null,
      source: req.headers.get("x-audio-source") === "recorded" ? "recorded" : "uploaded",
      name: safeDecode(req.headers.get("x-audio-name") ?? ""),
    });
    if (!result.ok) return json(result, result.reason === "too_large" ? 413 : result.reason === "locked" ? 409 : 422);
    return json(result);
  } catch (e) {
    logError("portal.greeting-audio", e);
    return json({ ok: false, reason: "unavailable" }, 503);
  }
}

/** Plays a greeting back to the client who made it. The id is only accepted for this session's own request. */
export async function GET(req: NextRequest) {
  try {
    const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
    if (!session) return json({ error: "session" }, 401);
    const id = req.nextUrl.searchParams.get("id") ?? "";
    if (!UUID.test(id)) return json({ error: "not_found" }, 404);
    const audio = await readGreetingAudio(session, id);
    if (!audio) return json({ error: "not_found" }, 404);
    return audioResponse(audio.data, audio.contentType, req.headers.get("range"), `inline; filename="greeting"`);
  } catch (e) {
    logError("portal.greeting-audio.read", e);
    return json({ error: "unavailable" }, 503);
  }
}

function safeDecode(v: string) {
  try {
    return decodeURIComponent(v).slice(0, 200);
  } catch {
    return "";
  }
}
