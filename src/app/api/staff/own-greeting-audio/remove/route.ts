import type { NextRequest } from "next/server";
import { can, getStaffState } from "@/lib/auth/staff";
import { guardJsonPost, json } from "@/lib/http";

/**
 * Dropping a recording from the draft only clears the draft's reference (the client sends the updated
 * draft). The stored audio is kept: saved revisions may use it, and staff cannot delete these rows.
 */
export async function POST(req: NextRequest) {
  const state = await getStaffState();
  if (state.status !== "ok") return json({ ok: false, reason: "session" }, 401);
  if (!can(state.staff, "operate")) return json({ ok: false, reason: "forbidden" }, 403);
  const g = await guardJsonPost(req, { bucket: "staff-own-greeting-audio-remove", limit: 60, windowSeconds: 600 });
  if ("error" in g) return g.error;
  return json({ ok: true });
}
