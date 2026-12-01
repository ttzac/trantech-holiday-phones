import type { NextRequest } from "next/server";
import { guardJsonPost, json, logError } from "@/lib/http";
import { previewInvitation } from "@/lib/portal/service";

/** Passive lookup for the landing page. Never changes request status. */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-preview", limit: 30, windowSeconds: 300, maxBytes: 2000 });
  if ("error" in g) return g.error;
  try {
    return json(await previewInvitation(String(g.body.token ?? ""), { fingerprint: g.fingerprint }));
  } catch (e) {
    logError("portal.preview", e);
    return json({ error: "unavailable" }, 503);
  }
}
