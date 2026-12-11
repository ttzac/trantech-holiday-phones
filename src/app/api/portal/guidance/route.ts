import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { guardJsonPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { resolveSession, saveGuidancePreference } from "@/lib/portal/service";

const body = z.object({ hintsEnabled: z.boolean() });

/** Remembers whether this customer wants automatic hints. It never touches a request or draft. */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-guidance", limit: 60, windowSeconds: 300, maxBytes: 1_000 });
  if ("error" in g) return g.error;
  const parsed = body.safeParse(g.body);
  if (!parsed.success) return json({ ok: false }, 422);
  try {
    const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
    if (!session) return json({ ok: false, reason: "session" }, 401);
    const result = await saveGuidancePreference(session, parsed.data.hintsEnabled);
    return json(result, result.ok ? 200 : 409);
  } catch (e) {
    logError("portal.guidance", e);
    return json({ ok: false }, 503);
  }
}
