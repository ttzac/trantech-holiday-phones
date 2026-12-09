import type { NextRequest } from "next/server";
import { can, getStaffState } from "@/lib/auth/staff";
import { guardJsonPost, json, logError } from "@/lib/http";
import { saveOwnDraft } from "@/lib/staff/own-hours";

/** Autosave of TranTech's own arrangements draft. Same contract as /api/portal/draft. Never creates a revision. */
export async function POST(req: NextRequest) {
  const state = await getStaffState();
  if (state.status !== "ok") return json({ ok: false, reason: "session" }, 401);
  if (!can(state.staff, "operate")) return json({ ok: false, reason: "forbidden" }, 403);
  const g = await guardJsonPost(req, { bucket: "staff-own-plan-draft", limit: 240, windowSeconds: 300 });
  if ("error" in g) return g.error;
  try {
    const result = await saveOwnDraft(state.staff, g.body.draft, Number(g.body.baseVersion ?? -1));
    return json(result, result.ok ? 200 : result.reason === "conflict" ? 409 : 422);
  } catch (e) {
    logError("staff.own-plan.draft", e);
    return json({ ok: false, reason: "unavailable" }, 503);
  }
}
