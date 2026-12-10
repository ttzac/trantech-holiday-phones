import type { NextRequest } from "next/server";
import { getStaffState } from "@/lib/auth/staff";
import { json, logError } from "@/lib/http";
import { listRequests, REQUEST_VIEWS, type RequestView } from "@/lib/staff/requests";
import { closureSpan, requiredByDate, requiredByState } from "@/lib/staff/closure";
import { deriveStatus } from "@/lib/staff/workflow";

/** One page of the request inbox for the workspace. Staff only; runs under RLS through `listRequests`. */
export async function GET(req: NextRequest) {
  const state = await getStaffState();
  if (state.status !== "ok") return json({ error: "unauthorised" }, 401);
  const sp = req.nextUrl.searchParams;
  const viewParam = sp.get("view") ?? "all";
  const view = (viewParam in REQUEST_VIEWS ? viewParam : "all") as RequestView;
  const campaign = sp.get("campaign");
  const campaignId = campaign && /^[0-9a-f-]{36}$/.test(campaign) ? campaign : undefined;
  const q = (sp.get("q") ?? "").slice(0, 100);
  const page = Math.min(Math.max(Number(sp.get("page")) || 1, 1), 1000);
  try {
    const { rows, hasMore, counts, leadDays } = await listRequests(state.staff, { view, q, campaignId, page });
    return json({
      page,
      hasMore,
      counts,
      rows: rows.map((r) => ({
        id: r.id,
        reference: r.reference,
        businessName: r.businessName,
        campaignName: r.campaignName,
        operation: r.operation,
        timezone: r.timezone,
        submittedAt: r.lastSubmittedAt ? r.lastSubmittedAt.toISOString() : null,
        closureStartsAt: r.closureStartsAt ? r.closureStartsAt.toISOString() : null,
        closureFirst: closureSpan(r.closureStartsAt, r.closureEndsAt, r.timezone)?.first ?? null,
        closureLast: closureSpan(r.closureStartsAt, r.closureEndsAt, r.timezone)?.last ?? null,
        requiredBy: requiredByDate(r.closureStartsAt, leadDays, r.timezone),
        requiredByState: requiredByState(requiredByDate(r.closureStartsAt, leadDays, r.timezone), r.implementationStatus, r.closureEndsAt, r.timezone),
        assignedName: r.assignedName,
        changed: r.unseen ? (r.revisionCount > 1 ? "amended" : "new") : null,
        flagged: r.needsReverification || r.riskFlags.length > 0,
        flagLabel: r.needsReverification ? "Amended after setup" : r.riskFlags.length > 0 ? "Call forwarding — verify" : null,
        implementationStatus: r.implementationStatus,
        responseStatus: r.responseStatus,
        status: deriveStatus(r.implementationStatus, r.responseStatus),
      })),
    });
  } catch (e) {
    logError("api.staff.requests", e);
    return json({ error: "Couldn't load requests." }, 500);
  }
}
