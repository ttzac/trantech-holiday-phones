import type { NextRequest } from "next/server";
import { can, getStaffState } from "@/lib/auth/staff";
import { audioResponse, guardBinaryPost, json, logError } from "@/lib/http";
import { GREETING_AUDIO_MAX_BYTES } from "@/lib/portal/audio";
import { readOwnGreetingAudio, storeOwnGreetingAudio } from "@/lib/staff/own-hours";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeDecode(v: string) {
  try {
    return decodeURIComponent(v).slice(0, 200);
  } catch {
    return "";
  }
}

/** Uploads TranTech's own recorded or chosen greeting. Operators only. */
export async function POST(req: NextRequest) {
  const state = await getStaffState();
  if (state.status !== "ok") return json({ ok: false, reason: "session" }, 401);
  if (!can(state.staff, "operate")) return json({ ok: false, reason: "forbidden" }, 403);
  const g = await guardBinaryPost(req, { bucket: "staff-own-greeting-audio", limit: 30, windowSeconds: 600, maxBytes: GREETING_AUDIO_MAX_BYTES, contentTypePrefix: "audio/" });
  if ("error" in g) return g.error;
  try {
    const duration = Number(req.headers.get("x-audio-duration-ms"));
    const result = await storeOwnGreetingAudio(state.staff, {
      data: g.data,
      durationMs: req.headers.get("x-audio-duration-ms") && Number.isFinite(duration) ? duration : null,
      source: req.headers.get("x-audio-source") === "recorded" ? "recorded" : "uploaded",
      name: safeDecode(req.headers.get("x-audio-name") ?? ""),
    });
    if (!result.ok) return json(result, result.reason === "too_large" ? 413 : 422);
    return json(result);
  } catch (e) {
    logError("staff.own-greeting-audio", e);
    return json({ ok: false, reason: "unavailable" }, 503);
  }
}

/** Staff-only playback (range requests supported), audited once per listen. */
export async function GET(req: NextRequest) {
  const state = await getStaffState();
  if (state.status !== "ok") return json({ error: "unauthorised" }, 401);
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return json({ error: "not_found" }, 404);
  try {
    const range = req.headers.get("range");
    const a = await readOwnGreetingAudio(state.staff, id, !range || /^bytes=0-/.test(range));
    if (!a) return json({ error: "not_found" }, 404);
    return audioResponse(a.data, a.contentType, range, `inline; filename="greeting"`);
  } catch (e) {
    logError("staff.own-greeting-audio.read", e);
    return json({ error: "unavailable" }, 503);
  }
}
