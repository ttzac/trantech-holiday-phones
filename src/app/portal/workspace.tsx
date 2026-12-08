"use client";

import { CalendarPlus, Check, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { MonthCalendar } from "@/components/portal/calendar/month-calendar";
import { AddArrangementsModal } from "@/components/portal/workspace/add-arrangements-modal";
import { AppShell } from "@/components/portal/workspace/app-shell";
import type { CalendarSelection, PortalView, WorkspaceData } from "@/components/portal/workspace/contracts";
import { DetailsPanel } from "@/components/portal/workspace/details-panel";
import { HelpView } from "@/components/portal/workspace/help-view";
import { HistoryView } from "@/components/portal/workspace/history-view";
import { RequestDetails } from "@/components/portal/workspace/request-details";
import { RequestsView } from "@/components/portal/workspace/requests-view";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { arrangementTitle, deriveOperation, reconcileHolidays, upsertArrangement, type ShutdownDays } from "@/lib/portal/arrangements";
import { arrangementStatuses, monthOf } from "@/lib/portal/calendar-model";
import { findOverlap } from "@/lib/portal/overlap";
import { holidayPeriod } from "@/lib/portal/presets";
import type { PortalRequestRow } from "@/lib/portal/request-types";
import type { Draft, Period } from "@/lib/portal/schema";
import { HolidayEditModal, HolidaysModal, HoursModal, ShutdownModal, type ModalCtx } from "./arrangement-modals";
import { PortalFlow, type FlowCtx } from "./flow";
import { OverlapDialog } from "./overlap-dialog";
import { usePortalDraft } from "./use-draft";

type Submitted = { revisionNumber: number; submittedAt: string; draft: Draft } | null;
type Open =
  | { kind: "add" }
  | { kind: "shutdown"; period: Period | null; range?: { start: string; end: string } }
  | { kind: "hours"; period: Period | null; day?: string }
  | { kind: "holidays" }
  | { kind: "holiday"; period: Period; isNew: boolean }
  | null;
type Toast = { text: string; undo?: () => void };

const subscribeDesktop = (cb: () => void) => {
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const isDesktopNow = () => window.matchMedia("(min-width: 1024px)").matches;

/** Fields the server fills in or the calendar never edits; ignored when deciding if there are unsent changes. */
const comparable = (d: Draft) => JSON.stringify({ ...d, step: 0, contactName: "", contactEmail: "", contactPhone: "" });

export function PortalWorkspace({
  initial,
  ctx,
  rows,
  support,
  intent,
  initialView,
}: {
  initial: {
    draft: Draft;
    version: number;
    reference: string;
    responseStatus: string;
    implementationStatus: string;
    clarification: string | null;
    submitted: Submitted;
  };
  ctx: FlowCtx & { tzLabel: string };
  rows: PortalRequestRow[];
  support: { supportEmail: string; supportPhone: string; companyName: string };
  intent: "normal" | "change" | null;
  initialView: PortalView;
}) {
  const startsOnConfirm = intent === "normal" && !initial.submitted && !initial.draft.operation;
  const sync = usePortalDraft(startsOnConfirm ? { ...initial.draft, operation: "normal", step: 4 } : initial.draft, initial.version);
  const { draft, setDraft } = sync;
  const [submitted, setSubmitted] = useState<Submitted>(initial.submitted);
  const [responseStatus, setResponseStatus] = useState(initial.responseStatus);
  const [implementationStatus, setImplementationStatus] = useState(initial.implementationStatus);
  const [view, setViewState] = useState<PortalView>(initialView);
  const [editing, setEditing] = useState(startsOnConfirm);
  const [month, setMonth] = useState(() => {
    // Open on the month of the next arrangement, so returning customers see their plans straight away.
    const next = initial.draft.periods.filter((p) => p.endDate >= ctx.today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    return monthOf(next && next.startDate > ctx.today ? next.startDate : ctx.today);
  });
  const [selection, setSelection] = useState<CalendarSelection>({ kind: "none" });
  const [open, setOpen] = useState<Open>(null);
  const [overlapOpen, setOverlapOpen] = useState(false);
  const [details, setDetails] = useState<{ reference: string; print: boolean } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktopNow, () => true);

  function setView(v: PortalView) {
    setViewState(v);
    setEditing(false);
    const url = new URL(window.location.href);
    if (v === "calendar") url.searchParams.delete("view");
    else url.searchParams.set("view", v);
    window.history.replaceState(null, "", url);
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 10_000 : 7_000);
    return () => clearTimeout(t);
  }, [toast]);

  const periods = draft.periods;
  const kept = draft.keptHolidays;
  const statuses = useMemo(() => arrangementStatuses(periods, submitted?.draft.periods ?? null, implementationStatus, responseStatus), [periods, submitted, implementationStatus, responseStatus]);
  const hasUnsentChanges = submitted ? comparable(draft) !== comparable(submitted.draft) : periods.length > 0 || draft.operation === "normal";
  const data: WorkspaceData = {
    businessName: ctx.businessName,
    timezone: ctx.timezone,
    tzLabel: ctx.tzLabel,
    today: ctx.today,
    holidays: ctx.holidays,
    tradingHours: ctx.tradingHours,
    draft,
    statuses,
    request: {
      reference: initial.reference,
      responseStatus,
      implementationStatus,
      submittedAt: submitted?.submittedAt ?? null,
      revisionNumber: submitted?.revisionNumber ?? null,
      hasUnsentChanges,
    },
  };
  const modalCtx: ModalCtx = { businessName: ctx.businessName, timezone: ctx.timezone, today: ctx.today, tzLabel: ctx.tzLabel, holidays: ctx.holidays, tradingHours: ctx.tradingHours };

  // Every change to the schedule goes through commit so holidays, the operation and overlaps stay right.
  function commit(next: Period[], nextKept: Period[] = kept) {
    const r = reconcileHolidays(next, nextKept, ctx.timezone);
    setDraft((d) => ({ ...d, periods: r.periods, keptHolidays: r.kept, operation: deriveOperation(r.periods, d.customHours) }));
    setOpen(null);
    if (findOverlap(r.periods, ctx.timezone)) setOverlapOpen(true);
  }
  function remove(p: Period) {
    const snapshot = { periods, kept };
    commit(
      periods.filter((x) => x.id !== p.id),
      kept.filter((x) => !p.holidayId || x.holidayId !== p.holidayId),
    );
    setSelection({ kind: "none" });
    setToast({
      text: `Removed “${arrangementTitle(p, ctx.holidays)}”.`,
      undo: () => {
        commit(snapshot.periods, snapshot.kept);
        setToast(null);
      },
    });
  }
  function edit(periodId: string) {
    const p = periods.find((x) => x.id === periodId);
    if (!p) return;
    if (p.holidayId) setOpen({ kind: "holiday", period: p, isNew: false });
    else setOpen(p.kind === "closed" ? { kind: "shutdown", period: p } : { kind: "hours", period: p });
  }
  function configureHoliday(holidayId: string) {
    const existing = periods.find((p) => p.holidayId === holidayId);
    if (existing) return setOpen({ kind: "holiday", period: existing, isNew: false });
    const h = ctx.holidays.find((x) => x.id === holidayId);
    if (h) setOpen({ kind: "holiday", period: holidayPeriod(h, () => crypto.randomUUID()), isNew: true });
  }
  function startAdd(kind: "shutdown" | "holidays" | "hours") {
    const range = selection.kind === "range" ? { start: selection.start, end: selection.end } : selection.kind === "date" ? { start: selection.date, end: selection.date } : undefined;
    if (kind === "holidays") setOpen({ kind: "holidays" });
    else if (kind === "shutdown") setOpen({ kind: "shutdown", period: null, range });
    else setOpen({ kind: "hours", period: null, day: range?.start });
  }

  // With nothing selected, a new shutdown starts on the campaign's typical closed days so many clients just confirm it.
  const suggested: ShutdownDays | null =
    open?.kind === "shutdown" && !open.period
      ? open.range
        ? { first: open.range.start, last: open.range.end, closeAt: null, resumeAt: null }
        : ctx.campaign.periodEnd >= ctx.today
          ? { first: ctx.campaign.periodStart < ctx.today ? ctx.today : ctx.campaign.periodStart, last: ctx.campaign.periodEnd, closeAt: null, resumeAt: null }
          : null
      : null;
  const others = (id?: string) => periods.filter((p) => p.id !== id);

  function startReview() {
    setDraft((d) => ({ ...d, step: d.operation === "normal" ? 4 : d.periods.length ? 2 : 1 }));
    setEditing(true);
    window.scrollTo({ top: 0 });
  }
  function openAsNormal() {
    setDraft((d) => ({ ...d, operation: "normal", periods: [], keptHolidays: [], step: 4 }));
    setEditing(true);
  }
  function onSubmitted(info: { revisionNumber: number; submittedAt: string; draft: Draft }) {
    setSubmitted(info);
    setImplementationStatus(info.draft.operation === "normal" ? "no_change_required" : "awaiting_review");
    setResponseStatus(info.revisionNumber > 1 ? "amended" : "submitted");
    setEditing(false);
    setViewState("calendar");
    const first = info.draft.periods[0];
    if (first) {
      setMonth(monthOf(first.startDate));
      // Highlight it in the details panel on a computer; on a phone that would cover the calendar with a sheet.
      if (desktop) setSelection({ kind: "arrangement", periodId: first.id, date: first.startDate });
    }
    setToast({ text: info.revisionNumber > 1 ? "Changes received. TranTech will review them. Your phones haven't changed yet." : "Request received. TranTech will review it. Your phones haven't changed yet." });
  }

  const liveRows = useMemo(
    () =>
      rows.map((r) =>
        r.current
          ? { ...r, implementationStatus, responseStatus, submittedAt: submitted?.submittedAt ?? r.submittedAt, revisionNumber: submitted?.revisionNumber ?? r.revisionNumber, submittedDraft: submitted?.draft ?? r.submittedDraft }
          : r,
      ),
    [rows, implementationStatus, responseStatus, submitted],
  );
  const detailRow = details ? (liveRows.find((r) => r.reference === details.reference) ?? null) : null;
  useEffect(() => {
    if (detailRow && details?.print) {
      const t = setTimeout(() => window.print(), 400);
      return () => clearTimeout(t);
    }
  }, [detailRow, details?.print]);

  const panel = (
    <DetailsPanel
      data={data}
      selection={selection}
      onAddShutdown={(range) => setOpen({ kind: "shutdown", period: null, range })}
      onAddHours={(range) => setOpen({ kind: "hours", period: null, day: range?.start })}
      onConfigureHoliday={configureHoliday}
      onEdit={edit}
      onViewRequest={() => setDetails({ reference: initial.reference, print: false })}
      onReviewAndSend={startReview}
      onClearSelection={() => setSelection({ kind: "none" })}
    />
  );

  const titles: Record<PortalView, string> = { calendar: "Calendar", requests: "My requests", history: "Request history", help: "Help and support" };
  const canSend = hasUnsentChanges && (periods.length > 0 || draft.operation === "normal");
  const actions = (
    <div className="flex items-center gap-2">
      {!submitted && periods.length === 0 && draft.operation !== "normal" && view === "calendar" && (
        <Button variant="ghost" size="sm" onPress={openAsNormal} className="max-sm:hidden">
          Nothing changing
        </Button>
      )}
      {canSend && view === "calendar" && (
        <Button variant="secondary" size="sm" onPress={startReview}>
          Review and send
        </Button>
      )}
      <Button variant="primary" aria-label="Add arrangements" size="sm" leadingIcon={<CalendarPlus aria-hidden />} onPress={() => setOpen({ kind: "add" })}>
        <span className="max-sm:hidden">Add arrangements</span>
        <span className="sm:hidden">Add</span>
      </Button>
    </div>
  );

  if (editing) {
    return (
      <div className="min-h-dvh bg-app">
        <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8 sm:px-6">
          <PortalFlow sync={sync} ctx={ctx} reference={initial.reference} hasSubmitted={Boolean(submitted)} onSubmitted={onSubmitted} onExit={() => setEditing(false)} />
        </div>
      </div>
    );
  }

  return (
    <>
      <AppShell
        businessName={ctx.businessName}
        support={support}
        view={view}
        onViewChange={setView}
        title={titles[view]}
        subtitle={view === "calendar" ? ctx.tzLabel : undefined}
        actions={actions}
        panel={view === "calendar" ? <div className="p-4">{panel}</div> : undefined}
      >
        {initial.clarification && responseStatus === "amendment_requested" && (
          <Alert tone="warning" title="TranTech needs a little more detail" className="m-4">
            <p className="whitespace-pre-line">{initial.clarification}</p>
          </Alert>
        )}
        {view === "calendar" && (
          <MonthCalendar month={month} onMonthChange={setMonth} today={ctx.today} timezone={ctx.timezone} periods={periods} holidays={ctx.holidays} statuses={statuses} selection={selection} onSelect={setSelection} onAddRange={(start, end) => setOpen({ kind: "shutdown", period: null, range: { start, end } })} />
        )}
        {view === "requests" && (
          <div className="p-4 sm:p-6">
            <RequestsView rows={liveRows} today={ctx.today} onOpen={(reference) => setDetails({ reference, print: false })} onAmend={() => setView("calendar")} onAddArrangements={() => setOpen({ kind: "add" })} />
          </div>
        )}
        {view === "history" && (
          <div className="p-4 sm:p-6">
            <HistoryView rows={liveRows} today={ctx.today} onOpen={(reference) => setDetails({ reference, print: false })} onPrint={(reference) => setDetails({ reference, print: true })} />
          </div>
        )}
        {view === "help" && <HelpView support={support} businessName={ctx.businessName} />}
      </AppShell>

      {/* Mobile: the details panel is a sheet over the calendar. */}
      {!desktop && view === "calendar" && selection.kind !== "none" && (
        <Modal isOpen onOpenChange={(o) => !o && setSelection({ kind: "none" })} title="Details">
          {panel}
        </Modal>
      )}

      <AddArrangementsModal isOpen={open?.kind === "add"} onClose={() => setOpen((o) => (o?.kind === "add" ? null : o))} onChoose={startAdd} />
      <ShutdownModal
        isOpen={open?.kind === "shutdown"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "shutdown" ? open.period : null}
        suggested={suggested}
        others={others(open?.kind === "shutdown" ? open.period?.id : undefined)}
        ctx={modalCtx}
        onSave={(p, alsoClosed) => commit([...upsertArrangement(periods, p, ctx.timezone), ...alsoClosed])}
        onRemove={open?.kind === "shutdown" && open.period ? () => remove(open.period!) : undefined}
      />
      <HoursModal
        isOpen={open?.kind === "hours"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "hours" ? open.period : null}
        defaultDay={(open?.kind === "hours" && open.day) || ctx.today}
        others={others(open?.kind === "hours" ? open.period?.id : undefined)}
        ctx={modalCtx}
        onSave={(p) => commit(upsertArrangement(periods, p, ctx.timezone))}
        onRemove={open?.kind === "hours" && open.period ? () => remove(open.period!) : undefined}
      />
      <HolidaysModal isOpen={open?.kind === "holidays"} onClose={() => setOpen(null)} periods={periods} kept={kept} ctx={modalCtx} onSave={(next) => commit(next)} />
      <HolidayEditModal
        isOpen={open?.kind === "holiday"}
        onClose={() => setOpen(null)}
        period={open?.kind === "holiday" ? open.period : null}
        ctx={modalCtx}
        onSave={(p) => commit(upsertArrangement(periods, p, ctx.timezone))}
        onRemove={() => (open?.kind === "holiday" && !open.isNew ? remove(open.period) : setOpen(null))}
      />
      <OverlapDialog isOpen={overlapOpen} onOpenChange={setOverlapOpen} periods={periods} timezone={ctx.timezone} onApply={(next) => setDraft((d) => ({ ...d, periods: next }))} />
      <RequestDetails
        row={detailRow}
        ctx={{ timezone: ctx.timezone, locations: ctx.locations, phoneSystems: ctx.phoneSystems, businessName: ctx.businessName }}
        onClose={() => setDetails(null)}
        onAmend={() => {
          setDetails(null);
          setView("calendar");
        }}
      />

      {toast && (
        <div role="status" aria-live="polite" className="fixed bottom-20 left-1/2 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg bg-inverse px-4 py-3 text-sm text-fg-inverse shadow-popover lg:bottom-6 print:hidden">
          <Check size={16} aria-hidden />
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={toast.undo} className="flex items-center gap-1 font-medium underline underline-offset-2">
              <Undo2 size={14} aria-hidden /> Undo
            </button>
          )}
          <button type="button" aria-label="Dismiss" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X size={14} aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
