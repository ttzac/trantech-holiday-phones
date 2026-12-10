import "server-only";
import { asStaff, type Staff } from "../auth/staff";
import { buildEntries, deadlineState, gridRange, implementationDeadline, isCalendarStatus, nextOwnClosure, parseMonth, ownClosureDays, type CalendarEntry, type CalendarRequest, type DeadlineState } from "./calendar";
import type { DayState } from "../portal/arrangements";
import { addDays, todayIn } from "../time";

/** All reads for the staff overview and the customer calendar. Always through asStaff (RLS). */

export type WorkRow = {
  id: string;
  reference: string;
  businessName: string;
  clientId: string;
  implementationStatus: string;
  responseStatus: string;
  needsReverification: boolean;
  assignedName: string | null;
  closureStartsAt: Date | null;
  closureEndsAt: Date | null;
  timezone: string;
  revisionCount: number;
  lastSubmittedAt: Date | null;
  /** Date the work must be set up by (closure start minus configuration_lead_days), in the client's timezone. */
  deadline: string | null;
  deadlineState: DeadlineState | null;
};

export type AttentionRow = WorkRow & { reason: "new" | "amended" | "clarification" | "overdue" | "approaching" };

export type OverviewData = {
  today: string;
  leadDays: number;
  attention: AttentionRow[];
  upcoming: WorkRow[];
  closures: { id: string; businessName: string; startDate: string; endDate: string; confirmed: boolean; implementationStatus: string }[];
  ownNext: { label: string; startDate: string; endDate: string } | null;
};

export async function loadOverview(staff: Staff): Promise<OverviewData> {
  return asStaff(staff, async (tx) => {
    const [settings] = await tx<{ lead: number; tz: string }[]>`select configuration_lead_days as lead, default_timezone as tz from app.settings where id = 1`;
    const leadDays = settings?.lead ?? 3;
    const today = todayIn(settings?.tz ?? "Australia/Brisbane");

    const rows = await tx<Omit<WorkRow, "deadline" | "deadlineState">[]>`
      select r.id, r.reference, cl.business_name, cl.id as client_id, r.implementation_status, r.response_status, r.needs_reverification,
             sp.full_name as assigned_name, r.closure_starts_at, r.closure_ends_at, cl.timezone, r.revision_count, r.last_submitted_at
        from app.requests r
        join app.clients cl on cl.id = r.client_id
        join app.campaigns c on c.id = r.campaign_id
        left join app.staff_profiles sp on sp.id = r.assigned_to
       where c.status <> 'archived'
         and (r.implementation_status in ('awaiting_review', 'awaiting_clarification')
              or (r.implementation_status in ('ready_to_configure', 'assigned', 'configuration_in_progress', 'configured')
                  and (r.closure_ends_at is null or r.closure_ends_at >= now())))
       order by r.closure_starts_at asc nulls last, r.last_submitted_at asc nulls last
       limit 200`;

    const work: WorkRow[] = rows.map((r) => {
      const deadline = implementationDeadline(r.closureStartsAt, r.timezone, leadDays);
      return { ...r, deadline, deadlineState: deadlineState(deadline, today, r.implementationStatus) };
    });

    const attention: AttentionRow[] = [];
    for (const r of work) {
      const reason: AttentionRow["reason"] | null =
        r.implementationStatus === "awaiting_review" ? (r.revisionCount > 1 ? "amended" : "new")
        : r.implementationStatus === "awaiting_clarification" ? "clarification"
        : r.deadlineState === "overdue" ? "overdue"
        : r.deadlineState === "approaching" ? "approaching"
        : null;
      if (reason) attention.push({ ...r, reason });
    }

    const upcoming = work
      .filter((r) => !["awaiting_review", "awaiting_clarification"].includes(r.implementationStatus) && r.closureStartsAt)
      .slice(0, 12);

    // Next customer closures from the current revisions' normalised closed periods.
    const closureRows = await tx<{ id: string; businessName: string; startDate: string; endDate: string; implementationStatus: string; responseStatus: string }[]>`
      select r.id, cl.business_name, to_char(min(cp.local_start_date), 'YYYY-MM-DD') as start_date, to_char(max(cp.local_end_date), 'YYYY-MM-DD') as end_date,
             r.implementation_status, r.response_status
        from app.closure_periods cp
        join app.requests r on r.id = cp.request_id and r.current_revision_id = cp.revision_id
        join app.clients cl on cl.id = r.client_id
        join app.campaigns c on c.id = r.campaign_id
       where cp.kind = 'closed' and cp.local_end_date >= ${today}::date and c.status <> 'archived'
         and r.implementation_status not in ('cancelled')
       group by r.id, cl.business_name, r.implementation_status, r.response_status
       order by min(cp.local_start_date), cl.business_name
       limit 8`;
    const closures = closureRows.map((r) => ({
      id: r.id,
      businessName: r.businessName,
      startDate: r.startDate,
      endDate: r.endDate,
      implementationStatus: r.implementationStatus,
      // "Confirmed" only once TranTech has reviewed it; before that it is a submitted, pending request.
      confirmed: ["ready_to_configure", "assigned", "configuration_in_progress", "configured", "verified", "completed"].includes(r.implementationStatus),
    }));

    const [own] = await tx<{ draft: unknown }[]>`select draft from app.own_plan where id = 1`;
    return { today, leadDays, attention, upcoming, closures, ownNext: nextOwnClosure(own?.draft ?? {}, today) };
  });
}

export type CalendarFilters = { month?: string; customerId?: string; status?: string; showOwn: boolean };
export type CalendarData = {
  today: string;
  month: string;
  entries: CalendarEntry[];
  customers: { id: string; name: string }[];
  ownDays: [string, DayState][];
  truncated: boolean;
};

const CALENDAR_LIMIT = 300;

export async function loadCalendar(staff: Staff, f: CalendarFilters): Promise<CalendarData> {
  const status = isCalendarStatus(f.status) ? f.status : null;
  const customerId = f.customerId && /^[0-9a-f-]{36}$/i.test(f.customerId) ? f.customerId : null;
  return asStaff(staff, async (tx) => {
    const [settings] = await tx<{ lead: number; tz: string }[]>`select configuration_lead_days as lead, default_timezone as tz from app.settings where id = 1`;
    const leadDays = settings?.lead ?? 3;
    const today = todayIn(settings?.tz ?? "Australia/Brisbane");
    const month = parseMonth(f.month, today);
    const { from, to } = gridRange(month);
    // Deadlines sit `leadDays` before a closure starts, so look that far ahead (+1 day for timezone slack).
    const padFrom = addDays(from, leadDays - 1);
    const padTo = addDays(to, leadDays + 2);

    const rows = await tx<CalendarRequest[]>`
      select r.id, r.client_id, cl.business_name, cl.timezone, r.implementation_status, r.closure_starts_at, rv.payload
        from app.requests r
        join app.clients cl on cl.id = r.client_id
        join app.campaigns c on c.id = r.campaign_id
        join app.request_revisions rv on rv.id = r.current_revision_id
       where c.status <> 'archived'
         and r.implementation_status not in ('cancelled', 'no_change_required', 'not_started')
         and (exists (select 1 from app.closure_periods cp where cp.request_id = r.id and cp.revision_id = r.current_revision_id
                       and cp.local_start_date <= ${to}::date and cp.local_end_date >= ${from}::date)
              or r.closure_starts_at between ${padFrom}::date and ${padTo}::date)
         ${customerId ? tx`and r.client_id = ${customerId}` : tx``}
         ${status ? tx`and r.implementation_status = ${status}` : tx``}
       order by r.closure_starts_at asc nulls last
       limit ${CALENDAR_LIMIT + 1}`;
    const truncated = rows.length > CALENDAR_LIMIT;
    const entries = buildEntries(rows.slice(0, CALENDAR_LIMIT), { from, to, today, leadDays });

    const customers = await tx<{ id: string; name: string }[]>`
      select id, business_name as name from app.clients order by business_name limit 500`;

    let ownDays: [string, DayState][] = [];
    if (f.showOwn) {
      const [own] = await tx<{ draft: unknown }[]>`select draft from app.own_plan where id = 1`;
      ownDays = [...ownClosureDays(own?.draft ?? {}, settings?.tz ?? "Australia/Brisbane", from, to)];
    }
    return { today, month, entries, customers, ownDays, truncated };
  });
}

export type OverviewExtras = {
  failedEmails: number;
  campaigns: { id: string; name: string; total: number; started: number; responded: number; configured: number; done: number; responseDeadline: string | null; overdue: boolean }[];
  restore: { id: string; requestId: string; title: string; dueAt: Date; businessName: string }[];
};

/** Secondary overview data: failed emails, running campaigns and open "restore normal operation" tasks. */
export async function loadOverviewExtras(staff: Staff, today: string): Promise<OverviewExtras> {
  return asStaff(staff, async (tx) => {
    const [failed, campaigns, restore] = await Promise.all([
      tx<{ n: number }[]>`select count(*)::int as n from app.email_outbox where status in ('failed', 'bounced') and updated_at > now() - interval '14 days'`,
      tx<OverviewExtras["campaigns"]>`
        select c.id, c.name, c.response_deadline,
               count(p.id) filter (where not p.is_excluded)::int as total,
               count(*) filter (where r.response_status in ('in_progress', 'submitted', 'amendment_requested', 'amended'))::int as started,
               count(r.current_revision_id)::int as responded,
               count(*) filter (where r.implementation_status in ('configured', 'verified', 'completed'))::int as configured,
               count(*) filter (where r.implementation_status in ('completed', 'no_change_required', 'verified'))::int as done,
               coalesce(c.response_deadline < ${today}::date, false) as overdue
          from app.campaigns c left join app.campaign_participants p on p.campaign_id = c.id left join app.requests r on r.participant_id = p.id
         where c.status in ('scheduled', 'active', 'paused') group by c.id order by c.period_start`,
      tx<OverviewExtras["restore"]>`
        select t.id, t.request_id, t.title, t.due_at, cl.business_name from app.follow_up_tasks t join app.requests r on r.id = t.request_id join app.clients cl on cl.id = r.client_id
         where t.status = 'open' and t.due_at < now() + interval '3 days' order by t.due_at limit 5`,
    ]);
    return { failedEmails: failed[0].n, campaigns, restore };
  });
}

