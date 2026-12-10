import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { guardJsonPost, json, logError, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { queueReviewReminder, resolveSession } from "@/lib/portal/service";

const body = z.object({ revisionNumber: z.number().int().nonnegative() });

export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-review-reminder", limit: 20, windowSeconds: 300, maxBytes: 1024 });
  if ("error" in g) return g.error;
  const parsed = body.safeParse(g.body);
  if (!parsed.success) return json({ ok: false }, 422);
  try {
    const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
    if (!session) return json({ ok: false }, 401);
    await queueReviewReminder(session, parsed.data.revisionNumber);
    return json({ ok: true });
  } catch (e) {
    logError("portal.review-reminder", e);
    return json({ ok: false }, 503);
  }
}
