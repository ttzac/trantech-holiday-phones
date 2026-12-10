"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrangementEntry } from "@/components/portal/arrangement-entry";
import { MonthCalendar } from "@/components/portal/calendar/month-calendar";
import { AppShell } from "@/components/portal/workspace/app-shell";
import type { PortalView } from "@/components/portal/workspace/contracts";
import { HelpView } from "@/components/portal/workspace/help-view";
import { HistoryView } from "@/components/portal/workspace/history-view";
import { RequestDetails } from "@/components/portal/workspace/request-details";
import { RequestsView } from "@/components/portal/workspace/requests-view";
import { ServiceStrip } from "@/components/portal/workspace/service-strip";
import { Alert } from "@/components/ui/alert";
import { arrangementStatuses, monthOf } from "@/lib/portal/calendar-model";
import type { HolidayOption } from "@/lib/portal/presets";
import type { PortalRequestRow } from "@/lib/portal/request-types";
import type { Draft } from "@/lib/portal/schema";

type Submitted = { revisionNumber: number; submittedAt: string; draft: Draft } | null;

export type PortalCtx = {
  businessName: string;
  timezone: string;
  tzLabel: string;
  today: string;
  periodStart: string;
  holidays: HolidayOption[];
  locations: { id: string; name: string; timezone: string }[];
  phoneSystems: { id: string; name: string; phoneNumbers: string[]; locationId: string | null }[];
};

/**
 * The customer portal while the arrangement workflow is being rebuilt: a read-only overview.
 * It shows the calendar, public holidays and the requests already sent. It never creates, edits or
 * submits an arrangement, so it holds no draft state and opening it cannot change a request.
 */
export function PortalOverview({
  ctx,
  rows,
  support,
  initialView,
  now,
  draft,
  submitted,
  responseStatus,
  implementationStatus,
  clarification,
}: {
  ctx: PortalCtx;
  rows: PortalRequestRow[];
  support: { supportEmail: string; supportPhone: string; companyName: string };
  initialView: PortalView;
  now: number;
  draft: Draft;
  submitted: Submitted;
  responseStatus: string;
  implementationStatus: string;
  clarification: string | null;
}) {
  const [view, setViewState] = useState<PortalView>(initialView);
  const [month, setMonth] = useState(() => {
    // Open on the month of the next arrangement; otherwise on the campaign's dates when they're still ahead.
    const next = draft.periods.filter((p) => p.endDate >= ctx.today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    if (next && next.startDate > ctx.today) return monthOf(next.startDate);
    return monthOf(!next && ctx.periodStart > ctx.today ? ctx.periodStart : ctx.today);
  });
  const [details, setDetails] = useState<{ reference: string; print: boolean } | null>(null);

  function setView(v: PortalView) {
    setViewState(v);
    const url = new URL(window.location.href);
    if (v === "calendar") url.searchParams.delete("view");
    else url.searchParams.set("view", v);
    window.history.replaceState(null, "", url);
  }

  const statuses = useMemo(
    () => arrangementStatuses(draft.periods, submitted?.draft.periods ?? null, implementationStatus, responseStatus),
    [draft.periods, submitted, implementationStatus, responseStatus],
  );
  // The session's own request reflects the live state; any other rows are shown as loaded.
  const liveRows = useMemo(
    () => rows.map((r) => (r.current ? { ...r, implementationStatus, responseStatus, submittedAt: submitted?.submittedAt ?? r.submittedAt, revisionNumber: submitted?.revisionNumber ?? r.revisionNumber, submittedDraft: submitted?.draft ?? r.submittedDraft } : r)),
    [rows, implementationStatus, responseStatus, submitted],
  );
  const detailRow = details ? (liveRows.find((r) => r.reference === details.reference) ?? null) : null;
  useEffect(() => {
    if (detailRow && details?.print) {
      const t = setTimeout(() => window.print(), 400);
      return () => clearTimeout(t);
    }
  }, [detailRow, details?.print]);

  const titles: Record<PortalView, string> = { calendar: "Holiday phone arrangements", requests: "Requests", history: "Requests", help: "Help and support" };

  return (
    <>
      <AppShell
        businessName={ctx.businessName}
        support={support}
        view={view}
        onViewChange={setView}
        title={titles[view]}
        subtitle={view === "calendar" ? "Your calendar, public holidays and requests." : undefined}
      >
        {view === "calendar" && (
          <div className="flex flex-col">
            <ArrangementEntry support={support} />
            {clarificationNotice(clarification, responseStatus)}
            <ServiceStrip rows={liveRows} holidays={ctx.holidays} initialNow={now} />
            <MonthCalendar planner readOnly timezoneLabel={ctx.tzLabel} month={month} onMonthChange={setMonth} today={ctx.today} timezone={ctx.timezone} periods={draft.periods} holidays={ctx.holidays} statuses={statuses} selection={{ kind: "none" }} onSelect={noop} />
          </div>
        )}
        {view === "requests" && (
          <div className="pt-4">
            <RequestsView rows={liveRows} today={ctx.today} onOpen={(ref) => setDetails({ reference: ref, print: false })} />
          </div>
        )}
        {view === "history" && (
          <div className="pt-4">
            <HistoryView rows={liveRows} today={ctx.today} onOpen={(ref) => setDetails({ reference: ref, print: false })} onPrint={(ref) => setDetails({ reference: ref, print: true })} />
          </div>
        )}
        {view === "help" && <HelpView support={support} businessName={ctx.businessName} />}
      </AppShell>
      <RequestDetails
        row={detailRow}
        ctx={{ timezone: ctx.timezone, locations: ctx.locations, phoneSystems: ctx.phoneSystems, businessName: ctx.businessName }}
        onClose={() => setDetails(null)}
      />
    </>
  );
}

const noop = () => {};

/** A message TranTech sent while asking for more detail. It stays visible even though replying is unavailable for now. */
function clarificationNotice(message: string | null, responseStatus: string) {
  if (!message || responseStatus !== "amendment_requested") return null;
  return (
    <Alert tone="warning" title="TranTech needs a little more detail" className="mb-6">
      <p className="whitespace-pre-line">{message}</p>
    </Alert>
  );
}
