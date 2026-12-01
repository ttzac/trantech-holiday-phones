import type { NextRequest } from "next/server";
import { asStaff, audit, getStaffState } from "@/lib/auth/staff";
import { toCsv } from "@/lib/csv";
import { json } from "@/lib/http";
import { IMPLEMENTATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { CALL_OPTION_LABELS } from "@/lib/portal/schema";

/** Authenticated, audited CSV export of requests. */
export async function GET(req: NextRequest) {
  const state = await getStaffState();
  if (state.status !== "ok") return json({ error: "unauthorised" }, 401);
  const campaign = req.nextUrl.searchParams.get("campaign");
  const campaignId = campaign && /^[0-9a-f-]{36}$/.test(campaign) ? campaign : null;
  const rows = await asStaff(state.staff, async (tx) => {
    const data = await tx<{ reference: string; businessName: string; maxoReference: string | null; campaignName: string; responseStatus: string; implementationStatus: string; operation: string | null; callOption: string | null; forwardNumber: string | null; greetingText: string | null; closureStartsAt: Date | null; closureEndsAt: Date | null; timezone: string; contactName: string | null; contactEmail: string | null; assigned: string | null; lastSubmittedAt: Date | null; completedAt: Date | null }[]>`
      select r.reference, cl.business_name, cl.maxo_reference, c.name as campaign_name, r.response_status, r.implementation_status,
             rv.payload->>'operation' as operation, rv.call_option, rv.forward_number, rv.greeting_text, r.closure_starts_at, r.closure_ends_at, cl.timezone,
             rv.payload->>'contactName' as contact_name, rv.payload->>'contactEmail' as contact_email, sp.full_name as assigned, r.last_submitted_at, r.completed_at
        from app.requests r join app.clients cl on cl.id = r.client_id join app.campaigns c on c.id = r.campaign_id
        left join app.request_revisions rv on rv.id = r.current_revision_id left join app.staff_profiles sp on sp.id = r.assigned_to
       where ${campaignId ? tx`r.campaign_id = ${campaignId}` : tx`c.status <> 'archived'`}
       order by c.period_start desc, cl.business_name`;
    await audit(tx, "export.requests", { type: "export", id: campaignId }, `Exported ${data.length} request(s) to CSV`);
    return data;
  });
  const csv = toCsv([
    ["Reference", "Business", "Maxo account", "Campaign", "Client response", "Setup status", "Operating", "Call handling", "Forward to", "Greeting", "Closure starts", "Back to normal", "Timezone", "Contact", "Contact email", "Assigned", "Submitted", "Completed"],
    ...rows.map((r) => [
      r.reference, r.businessName, r.maxoReference, r.campaignName, RESPONSE_STATUS[r.responseStatus]?.label, IMPLEMENTATION_STATUS[r.implementationStatus]?.label, r.operation,
      r.callOption && r.callOption !== "normal" ? CALL_OPTION_LABELS[r.callOption as keyof typeof CALL_OPTION_LABELS] : r.callOption, r.forwardNumber, r.greetingText,
      r.closureStartsAt, r.closureEndsAt, r.timezone, r.contactName, r.contactEmail, r.assigned, r.lastSubmittedAt, r.completedAt,
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="phone-requests-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
