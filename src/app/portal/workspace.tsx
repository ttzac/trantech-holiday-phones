"use client";

import { Plus, Check, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { useGreetingTemplateSync } from "@/components/shared/arrangement-editors/greeting-editor";
import { BottomSheet } from "@/components/portal/workspace/bottom-sheet";
import { ServiceStrip } from "@/components/portal/workspace/service-strip";
import { Tour } from "@/components/portal/onboarding/tour";
import { useTour, type SavedTour } from "@/components/portal/onboarding/use-tour";
import { Modal } from "@/components/ui/modal";
import { arrangementTitle, deriveOperation, reconcileHolidays, upsertArrangement, type ShutdownDays } from "@/lib/portal/arrangements";
import { arrangementStatuses, monthOf } from "@/lib/portal/calendar-model";
import { findOverlap } from "@/lib/portal/overlap";
import { holidayPeriod } from "@/lib/portal/presets";
import type { PortalRequestRow } from "@/lib/portal/request-types";
import { type Draft, type Period } from "@/lib/portal/schema";
import { HolidayEditModal, HolidaysModal, HoursModal, ShutdownModal, type ModalCtx } from "./arrangement-modals";
import { CallsDialog } from "./dialogs/calls-dialog";
import { GreetingDialog, greetingCtxOf } from "./dialogs/greeting-dialog";
import { newIdempotencyKey, ReviewDialog, type ReviewTarget } from "./dialogs/review-dialog";
import { OverlapDialog } from "./overlap-dialog";
import type { FlowCtx } from "./types";
import { usePortalDraft } from "./use-draft";

type Submitted = { revisionNumber: number; submittedAt: string; draft: Draft } | null;
type Open =
  | { kind: "add" }
  | { kind: "shutdown"; period: Period | null; range?: { start: string; end: string } }
  | { kind: "hours"; period: Period | null; day?: string; range?: { start: string; end: string } }
  | { kind: "holidays" }
  | { kind: "holiday"; period: Period; isNew: boolean }
  | null;
type Dialog = "review" | "calls" | "greeting" | null;
type Toast = { text: string; undo?: () => void };

/** Fields the server fills in or the calendar never edits; ignored when deciding if there are unsent changes. */
const comparable = (d: Draft) => JSON.stringify({ ...d, step: 0, contactName: "", contactEmail: "", contactPhone: "" });

export function PortalWorkspace({
  initial,
  ctx,
  rows,
  support,
  intent,
  initialView,
  onboarding,
}: {
  initial: {
    draft: Draft;
    version: number;
    now: number;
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
  onboarding: SavedTour;
}) {
  const startsOnConfirm = intent === "normal" && !initial.submitted && !initial.draft.operation;
  const sync = usePortalDraft(startsOnConfirm ? { ...initial.draft, operation: "normal", step: 4 } : initial.draft, initial.version);
  const { draft, setDraft, setDraftSilent } = sync;
  const gctx = useMemo(() => greetingCtxOf(ctx), [ctx]);
  // Keep the recommended wording in step with the dates and call handling, whichever dialog changed them.
  useGreetingTemplateSync(draft, setDraftSilent, gctx);
  const validationCtx = useMemo(
    () => ({
      timezone: ctx.timezone,
      campaignStart: ctx.campaign.periodStart,
      campaignEnd: ctx.campaign.periodEnd,
      today: ctx.today,
      allowedLocationIds: ctx.locations.map((l) => l.id),
      allowedPhoneSystemIds: ctx.phoneSystems.map((p) => p.id),
    }),
    [ctx],
  );
  const [submitted, setSubmitted] = useState<Submitted>(initial.submitted);
  const [responseStatus, setResponseStatus] = useState(initial.responseStatus);
  const [implementationStatus, setImplementationStatus] = useState(initial.implementationStatus);
  const [view, setViewState] = useState<PortalView>(initialView);
  const [dialog, setDialog] = useState<Dialog>(startsOnConfirm ? "review" : null);
  /** True while a calls/greeting dialog was opened from the review, so closing it returns there. */
  const [resumeReview, setResumeReview] = useState(false);
  const idem = useRef(newIdempotencyKey());
  const [month, setMonth] = useState(() => {
    // Open on the month of the next arrangement, so returning customers see their plans straight away.
    const next = initial.draft.periods.filter((p) => p.endDate >= ctx.today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    if (next && next.startDate > ctx.today) return monthOf(next.startDate);
    // Nothing planned yet: open on the campaign's dates when they're still ahead, so the first screen is the one that matters.
    return monthOf(!next && ctx.campaign.periodStart > ctx.today ? ctx.campaign.periodStart : ctx.today);
  });
  const [selection, setSelection] = useState<CalendarSelection>({ kind: "none" });
  const [open, setOpen] = useState<Open>(null);
  const [overlapOpen, setOverlapOpen] = useState(false);
  const [details, setDetails] = useState<{ reference: string; print: boolean } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [received, setReceived] = useState(false);
  const [reviewStage, setReviewStage] = useState<"phones" | "send">("phones");
  const tour = useTour(onboarding);

  function setView(v: PortalView) {
    setSelection({ kind: "none" });
    setViewState(v);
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
  const modalCtx: ModalCtx = { guided: true, businessName: ctx.businessName, timezone: ctx.timezone, today: ctx.today, tzLabel: ctx.tzLabel, holidays: ctx.holidays, tradingHours: ctx.tradingHours };

  // Every change to the schedule goes through commit so holidays, the operation and overlaps stay right.
  function commit(next: Period[], nextKept: Period[] = kept) {
    const r = reconcileHolidays(next, nextKept, ctx.timezone);
    setDraft((d) => ({ ...d, periods: r.periods, keptHolidays: r.kept, operation: deriveOperation(r.periods, d.customHours) }));
    setOpen(null);
    if (findOverlap(r.periods, ctx.timezone)) setOverlapOpen(true);
  }
  /** Show the month a new or changed arrangement is in, so it never disappears off-screen. */
  function reveal(p: Period) {
    if (p.startDate) setMonth(monthOf(p.startDate));
  }
  function continueFromDates() {
    if (!sync.draftRef.current.periods.length) return;
    setSelection({ kind: "none" });
    setReviewStage("phones");
    setDialog("review");
  }
  /** The new dates overlapped existing records: remove those and add the new one in their place. */
  function replaceExisting(p: Period, removeIds: string[], alsoClosed: Period[] = []) {
    const removed = periods.filter((x) => removeIds.includes(x.id));
    const nextKept = kept.filter((k) => !removed.some((x) => x.holidayId && x.holidayId === k.holidayId));
    commit([...upsertArrangement(periods.filter((x) => !removeIds.includes(x.id)), p, ctx.timezone), ...alsoClosed], nextKept);
    reveal(p);
    continueFromDates();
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
    else setOpen({ kind: "hours", period: null, day: range?.start, range });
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
    setReviewStage("phones");
    setResumeReview(false);
    setDialog("review");
  }
  function openAsNormal() {
    setDraft((d) => ({ ...d, operation: "normal", periods: [], keptHolidays: [], step: 4 }));
    setResumeReview(false);
    setDialog("review");
  }
  function openEditor(which: "calls" | "greeting", fromReview: boolean) {
    setResumeReview(fromReview);
    setDialog(which);
  }
  function closeEditor() {
    setDialog(resumeReview ? "review" : null);
    setResumeReview(false);
  }
  function saveEditor(patch: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...patch }));
    closeEditor();
  }
  function editFromReview(target: ReviewTarget) {
    if (target.kind === "calls" || target.kind === "greeting") return openEditor(target.kind, true);
    setDialog(null);
    if (target.periodId) edit(target.periodId);
    else if (periods.length === 1) edit(periods[0].id);
    else setOpen({ kind: "add" });
  }
  function onSubmitted(info: NonNullable<Submitted> & { responseStatus: string; implementationStatus: string }) {
    setSubmitted(info);
    setImplementationStatus(info.implementationStatus);
    setResponseStatus(info.responseStatus);
    setDialog(null);
    setView("calendar");
    if (info.draft.periods[0]) reveal(info.draft.periods[0]);
    setSelection({ kind: "none" });
    setReceived(true);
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
      onAddHours={(range) => setOpen({ kind: "hours", period: null, day: range?.start, range })}
      onConfigureHoliday={configureHoliday}
      onEdit={edit}
      onViewRequest={() => setDetails({ reference: initial.reference, print: false })}
      onReviewAndSend={startReview}
      onEditCalls={() => openEditor("calls", false)}
      onEditGreeting={() => openEditor("greeting", false)}
      onClearSelection={() => setSelection({ kind: "none" })}
    />
  );

  const titles: Record<PortalView, string> = { calendar: "Holiday phone arrangements", requests: "Requests", history: "Requests", help: "Help and support" };
  const canSend = hasUnsentChanges && (periods.length > 0 || draft.operation === "normal");
  const actions = view !== "help" && (
    <span data-tour-id="add"><Button variant="primary" size="lg" className="rounded-sm bg-none bg-accent shadow-none data-hovered:bg-accent-hover" leadingIcon={<Plus aria-hidden />} onPress={() => setOpen({ kind: "add" })}>Add arrangement</Button></span>
  );
  const serviceAction = canSend ? (
    <Button size="lg" variant="ghost" onPress={startReview}>Review draft</Button>
  ) : !submitted && periods.length === 0 ? (
    <Button size="lg" variant="ghost" onPress={openAsNormal}>Confirm no changes needed</Button>
  ) : submitted ? (
    <Button size="lg" variant="ghost" onPress={() => setDetails({ reference: initial.reference, print: false })}>View request</Button>
  ) : null;

  return (
    <>
      <AppShell
        businessName={ctx.businessName}
        support={support}
        view={view}
        onViewChange={setView}
        title={titles[view]}
        subtitle={view === "calendar" ? "Manage how your calls are handled while you're away." : undefined}
        actions={actions}
      >
        {initial.clarification && responseStatus === "amendment_requested" && (
          <Alert tone="warning" title="TranTech needs a little more detail" className="m-4">
            <p className="whitespace-pre-line">{initial.clarification}</p>
          </Alert>
        )}
        {view === "calendar" && (
          <div className="flex flex-col">
            <ServiceStrip rows={liveRows} holidays={ctx.holidays} initialNow={initial.now} action={serviceAction} />
            <div data-tour-id="calendar" className="min-h-0 flex-1">
              <MonthCalendar planner timezoneLabel={ctx.tzLabel} month={month} onMonthChange={setMonth} today={ctx.today} timezone={ctx.timezone} periods={periods} holidays={ctx.holidays} statuses={statuses} selection={selection} onSelect={setSelection} onAddRange={(start, end) => setOpen({ kind: "shutdown", period: null, range: { start, end } })} />
            </div>
          </div>
        )}
        {view === "requests" && (
          <div className="pt-4">
            <RequestsView rows={liveRows} today={ctx.today} onOpen={(reference) => setDetails({ reference, print: false })} onAmend={() => setView("calendar")} />
          </div>
        )}
        {view === "history" && (
          <div className="pt-4">
            <HistoryView rows={liveRows} today={ctx.today} onOpen={(reference) => setDetails({ reference, print: false })} onPrint={(reference) => setDetails({ reference, print: true })} />
          </div>
        )}
        {view === "help" && <HelpView support={support} businessName={ctx.businessName} onShowTopic={(id) => { setView("calendar"); tour.showTopic(id); }} onReplayTour={() => { setView("calendar"); tour.startMain(); }} />}
      </AppShell>

      {view === "calendar" && selection.kind !== "none" && !open && !dialog && !details && (
        <BottomSheet isOpen onClose={() => setSelection({ kind: "none" })} label="Details">{panel}</BottomSheet>
      )}

      <AddArrangementsModal guided isOpen={open?.kind === "add"} onClose={() => setOpen((o) => (o?.kind === "add" ? null : o))} onChoose={startAdd} />
      <ShutdownModal
        isOpen={open?.kind === "shutdown"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "shutdown" ? open.period : null}
        suggested={suggested}
        others={others(open?.kind === "shutdown" ? open.period?.id : undefined)}
        ctx={modalCtx}
        onSave={(p, alsoClosed) => {
          commit([...upsertArrangement(periods, p, ctx.timezone), ...alsoClosed]);
          reveal(p);
          continueFromDates();
        }}
        onRemove={open?.kind === "shutdown" && open.period ? () => remove(open.period!) : undefined}
        onEditExisting={(p) => edit(p.id)}
        onReplace={(p, alsoClosed, ids) => replaceExisting(p, ids, alsoClosed)}
      />
      <HoursModal
        isOpen={open?.kind === "hours"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "hours" ? open.period : null}
        selectedRange={open?.kind === "hours" ? open.range : undefined}
        defaultDay={(open?.kind === "hours" && open.day) || (ctx.campaign.periodStart > ctx.today ? ctx.campaign.periodStart : ctx.today)}
        others={others(open?.kind === "hours" ? open.period?.id : undefined)}
        ctx={modalCtx}
        onSave={(p) => {
          commit(upsertArrangement(periods, p, ctx.timezone));
          reveal(p);
          continueFromDates();
        }}
        onRemove={open?.kind === "hours" && open.period ? () => remove(open.period!) : undefined}
        onEditExisting={(p) => edit(p.id)}
        onReplace={(p, ids) => replaceExisting(p, ids)}
      />
      <HolidaysModal isOpen={open?.kind === "holidays"} onClose={() => setOpen(null)} periods={periods} kept={kept} ctx={modalCtx} onSave={(next) => {
          commit(next);
          continueFromDates();
        }} />
      <HolidayEditModal
        isOpen={open?.kind === "holiday"}
        onClose={() => setOpen(null)}
        period={open?.kind === "holiday" ? open.period : null}
        ctx={modalCtx}
        onSave={(p) => {
          commit(upsertArrangement(periods, p, ctx.timezone));
          reveal(p);
          continueFromDates();
        }}
        onRemove={() => (open?.kind === "holiday" && !open.isNew ? remove(open.period) : setOpen(null))}
      />
      <Modal isOpen={received} onOpenChange={setReceived} title="Your request has been received"
        description={submitted?.draft.operation === "normal" ? "TranTech has received your confirmation." : "TranTech will review your holiday phone arrangements."}
        footer={() => <>
          <Button size="lg" variant="ghost" onPress={() => { setReceived(false); setDetails({ reference: initial.reference, print: false }); }}>View request</Button>
          <Button size="lg" variant="primary" onPress={() => setReceived(false)}>Done</Button>
        </>}>
        <p className="text-base text-fg-secondary">Request reference <strong className="font-semibold text-fg">{initial.reference}</strong></p>
      </Modal>
      {dialog === "review" && !overlapOpen && (
        <ReviewDialog sync={sync} ctx={ctx} reference={initial.reference} hasSubmitted={Boolean(submitted)} revisionNumber={submitted?.revisionNumber ?? 0} idemRef={idem} validationCtx={validationCtx} stage={reviewStage} setStage={setReviewStage}
          onAddDates={() => { setDialog(null); setOpen({ kind: "add" }); }}
          onClose={() => { setDialog(null); setToast({ text: "Your draft is available on the calendar. TranTech will receive it when you submit." }); }} onEdit={editFromReview} onSubmitted={onSubmitted} />
      )}
      {dialog === "calls" && <CallsDialog draft={draft} ctx={ctx} onSave={saveEditor} onClose={closeEditor} />}
      {dialog === "greeting" && <GreetingDialog draft={draft} ctx={ctx} gctx={gctx} onSave={saveEditor} onClose={closeEditor} />}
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

      {tour.active && <Tour steps={tour.active.steps} index={tour.active.index} onGo={tour.go} onClose={tour.close} />}

      {toast && (
        <div role="status" aria-live="polite" className="fixed bottom-36 left-1/2 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg bg-inverse px-4 py-3 text-sm text-fg-inverse shadow-popover lg:bottom-6 print:hidden">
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
