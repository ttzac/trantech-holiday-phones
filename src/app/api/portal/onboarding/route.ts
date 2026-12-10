import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { guardJsonPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { resolveSession, saveOnboarding } from "@/lib/portal/service";

const body = z.object({
  version: z.number().int().min(1).max(100),
  status: z.enum(["in_progress", "completed", "dismissed"]),
  step: z.number().int().min(0).max(20),
  lastCompletedStep: z.number().int().min(-1).max(20),
});

/** Remembers how far a customer got through the guided tour. It never touches a request or draft. */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-onboarding", limit: 120, windowSeconds: 300, maxBytes: 2_000 });
  if ("error" in g) return g.error;
  const parsed = body.safeParse(g.body);
  if (!parsed.success) return json({ ok: false }, 422);
  try {
    const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
    if (!session) return json({ ok: false, reason: "session" }, 401);
    await saveOnboarding(session, parsed.data);
    return json({ ok: true });
  } catch (e) {
    logError("portal.onboarding", e);
    return json({ ok: false }, 503);
  }
}
