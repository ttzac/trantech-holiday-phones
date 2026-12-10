"use client";

import { CalendarPlus, Check, CircleHelp, Ellipsis, PhoneIncoming, MessageSquareText, Undo2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useGreetingTemplateSync } from "@/components/shared/arrangement-editors/greeting-editor";
import { BottomSheet } from "@/components/portal/workspace/bottom-sheet";
import { Checklist } from "@/components/portal/onboarding/checklist";
import { Tour } from "@/components/portal/onboarding/tour";
import { useTour, type SavedTour } from "@/components/portal/onboarding/use-tour";
import { Welcome } from "@/components/portal/onboarding/welcome";
import { SavedDialog } from "./saved-dialog";
import { arrangementTitle, deriveOperation, reconcileHolidays, upsertArrangement, type ShutdownDays } from "@/lib/portal/arrangements";
import { arrangementStatuses, monthOf } from "@/lib/portal/calendar-model";
import { findOverlap } from "@/lib/portal/overlap";
import { holidayPeriod } from "@/lib/portal/presets";
import type { PortalRequestRow } from "@/lib/portal/request-types";
import { draftNeedsGreeting, type Draft, type Period } from "@/lib/portal/schema";
import { formatShortDate } from "@/lib/time";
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
  | { kind: "hours"; period: Period | null; day?: string }
  | { kind: "holidays" }
  | { kind: "holiday"; period: Period; isNew: boolean }
  | null;
type Dialog = "review" | "calls" | "greeting" | null;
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
  onboarding,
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
  const [leftReview, setLeftReview] = useState(false);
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
  const [confirm, setConfirm] = useState<{ justId: string | null } | null>(null);
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktopNow, () => true);
  // First visit only, and never for someone who already has arrangements or came to say "nothing is changing".
  const tour = useTour({ saved: onboarding, eligible: intent !== "normal" && !startsOnConfirm && !initial.submitted && initial.draft.periods.length === 0 });

  function setView(v: PortalView) {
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
  const modalCtx: ModalCtx = { businessName: ctx.businessName, timezone: ctx.timezone, today: ctx.today, tzLabel: ctx.tzLabel, holidays: ctx.holidays, tradingHours: ctx.tradingHours };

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
  /** Show the confirmation: everything planned so far, then "add more or send". */
  function saved(p: Period | null) {
    setConfirm({ justId: p?.id ?? null });
  }
  /** The new dates overlapped existing records: remove those and add the new one in their place. */
  function replaceExisting(p: Period, removeIds: string[], alsoClosed: Period[] = []) {
    const removed = periods.filter((x) => removeIds.includes(x.id));
    const nextKept = kept.filter((k) => !removed.some((x) => x.holidayId && x.holidayId === k.holidayId));
    commit([...upsertArrangement(periods.filter((x) => !removeIds.includes(x.id)), p, ctx.timezone), ...alsoClosed], nextKept);
    reveal(p);
    saved(p);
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
    if (target.kind === "calls") return openEditor("calls", true);
    if (target.kind === "greeting") return openEditor("greeting", true);
    // Dates live on the calendar: go back to it with the arrangement selected, so Edit is one press away.
    setDialog(null);
    setView("calendar");
    const p = (target.periodId && periods.find((x) => x.id === target.periodId)) || periods[0];
    if (p) {
      setMonth(monthOf(p.startDate));
      setSelection({ kind: "arrangement", periodId: p.id, date: p.startDate });
    }
    setToast({ text: p ? "Change your dates here, then choose Review and send." : "Add your dates on the calendar, then choose Review and send." });
  }
  function onSubmitted(info: { revisionNumber: number; submittedAt: string; draft: Draft }) {
    setLeftReview(false);
    setSubmitted(info);
    setImplementationStatus(info.draft.operation === "normal" ? "no_change_required" : "awaiting_review");
    setResponseStatus(info.revisionNumber > 1 ? "amended" : "submitted");
    setDialog(null);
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

  // A tapped empty day (or range) on a phone: nothing there yet, so offer to add instead of opening a sheet.
  const selStart = selection.kind === "date" ? selection.date : selection.kind === "range" ? selection.start : null;
  const selEnd = selection.kind === "date" ? selection.date : selection.kind === "range" ? selection.end : null;
  const emptyRange = selStart && selEnd && !periods.some((p) => p.startDate && p.startDate <= selEnd && p.endDate >= selStart) ? { start: selStart, end: selEnd } : null;
  const sheetOpen = selection.kind !== "none" && !emptyRange;
  const dayText = (d: string) => formatShortDate(d).split(" ").slice(1).join(" ");
  const rangeText = (r: { start: string; end: string }) => (r.start === r.end ? dayText(r.start) : `${dayText(r.start)} – ${dayText(r.end)}`);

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
      onEditCalls={() => openEditor("calls", false)}
      onEditGreeting={() => openEditor("greeting", false)}
      onClearSelection={() => setSelection({ kind: "none" })}
    />
  );

  const titles: Record<PortalView, string> = { calendar: "Calendar", requests: "My requests", history: "Request history", help: "Help and support" };
  const greetingApplies = draft.operation !== "normal" && draftNeedsGreeting(draft);
  // Hidden once everything is sent, and for a business that said nothing is changing.
  const showChecklist = draft.operation !== "normal" && (!submitted || hasUnsentChanges);
  const canSend = hasUnsentChanges && (periods.length > 0 || draft.operation === "normal");
  const actions = (
    <div className="flex items-center gap-2">
      {!submitted && periods.length === 0 && draft.operation !== "normal" && view === "calendar" && (
        <Button variant="ghost" size="sm" onPress={openAsNormal} className="max-sm:hidden">
          Nothing changing
        </Button>
      )}
      {canSend && view === "calendar" && (
        <span data-tour-id="review" className="inline-flex">
          <Button variant="secondary" size="sm" aria-label="Review and send" onPress={startReview}>
            <span className="max-sm:hidden">Review and </span>
            <span className="sm:hidden">Send</span>
            <span className="max-sm:hidden">send</span>
          </Button>
        </span>
      )}
      {(view === "calendar" || view === "requests") && (
        <span data-tour-id="add" className="inline-flex">
          <Button variant="primary" aria-label="Add arrangements" size="sm" leadingIcon={<CalendarPlus aria-hidden />} onPress={() => setOpen({ kind: "add" })}>
            <span className="max-sm:hidden">Add arrangements</span>
            <span className="sm:hidden">Add</span>
          </Button>
        </span>
      )}
      {view === "calendar" && (
        <span data-tour-id="more-actions" className="inline-flex">
        <MenuTrigger>
          <IconButton variant="secondary" size="sm" aria-label="More actions">
            <Ellipsis />
          </IconButton>
          <Menu
            onAction={(key) => {
              if (key === "calls") openEditor("calls", false);
              else if (key === "greeting") openEditor("greeting", false);
              else if (key === "onboarding") tour.startMain();
            }}
          >
            <MenuItem id="onboarding" icon={<CircleHelp />}>
              Show onboarding tour
            </MenuItem>
            <MenuItem id="calls" icon={<PhoneIncoming />}>
              Edit incoming calls
            </MenuItem>
            {greetingApplies ? (
              <MenuItem id="greeting" icon={<MessageSquareText />}>
                Edit greeting
              </MenuItem>
            ) : null}
          </Menu>
        </MenuTrigger>
        </span>
      )}
    </div>
  );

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
        panel={view === "calendar" ? <div data-tour-id="details" className="p-4">{panel}</div> : undefined}
      >
        {leftReview && hasUnsentChanges && (
          <Alert className="m-4" tone="warning" title={submitted ? "Your changes haven't been sent" : "Your request hasn't been sent"} actions={
            <Button size="sm" onPress={startReview}>Finish review</Button>
          }>
            TranTech will receive it after you send it.
          </Alert>
        )}
        {initial.clarification && responseStatus === "amendment_requested" && (
          <Alert tone="warning" title="TranTech needs a little more detail" className="m-4">
            <p className="whitespace-pre-line">{initial.clarification}</p>
          </Alert>
        )}
        {view === "calendar" && (
          <div className="flex h-full flex-col">
            {showChecklist && (
              <Checklist
                items={[
                  { id: "dates", label: "Confirm your holiday dates", done: periods.length > 0, onPress: () => setOpen({ kind: "add" }) },
                  { id: "calls", label: "Choose your phone arrangements", done: draft.callOption !== null, onPress: () => openEditor("calls", false) },
                  { id: "send", label: "Review and send", done: Boolean(submitted) && !hasUnsentChanges, onPress: startReview },
                ]}
              />
            )}
            <div data-tour-id="calendar" className="min-h-0 flex-1">
              <MonthCalendar month={month} onMonthChange={setMonth} today={ctx.today} timezone={ctx.timezone} periods={periods} holidays={ctx.holidays} statuses={statuses} selection={selection} onSelect={setSelection} onAddRange={(start, end) => setOpen({ kind: "shutdown", period: null, range: { start, end } })} />
            </div>
          </div>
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
        {view === "help" && <HelpView support={support} businessName={ctx.businessName} onShowTopic={(id) => { setView("calendar"); tour.showTopic(id); }} onReplayTour={() => { setView("calendar"); tour.startMain(); }} />}
      </AppShell>

      {/* Mobile: holidays and arrangements open a bottom sheet; an empty day or range shows a compact action bar instead. */}
      {!desktop && view === "calendar" && sheetOpen && (
        <BottomSheet isOpen onClose={() => setSelection({ kind: "none" })} label="Details">
          {panel}
        </BottomSheet>
      )}
      {!desktop && view === "calendar" && emptyRange && !open && !dialog && (
        <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2 border-t border-line bg-surface px-4 py-2 shadow-popover print:hidden">
          <Button variant="primary" className="flex-1" onPress={() => setOpen({ kind: "shutdown", period: null, range: emptyRange })}>
            Add shutdown for {rangeText(emptyRange)}
          </Button>
          <IconButton variant="ghost" aria-label="Clear selection" onPress={() => setSelection({ kind: "none" })}>
            <X />
          </IconButton>
        </div>
      )}

      <AddArrangementsModal isOpen={open?.kind === "add"} onClose={() => setOpen((o) => (o?.kind === "add" ? null : o))} onChoose={startAdd} />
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
          saved(p);
        }}
        onRemove={open?.kind === "shutdown" && open.period ? () => remove(open.period!) : undefined}
        onEditExisting={(p) => edit(p.id)}
        onReplace={(p, alsoClosed, ids) => replaceExisting(p, ids, alsoClosed)}
      />
      <HoursModal
        isOpen={open?.kind === "hours"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "hours" ? open.period : null}
        defaultDay={(open?.kind === "hours" && open.day) || (ctx.campaign.periodStart > ctx.today ? ctx.campaign.periodStart : ctx.today)}
        others={others(open?.kind === "hours" ? open.period?.id : undefined)}
        ctx={modalCtx}
        onSave={(p) => {
          commit(upsertArrangement(periods, p, ctx.timezone));
          reveal(p);
          saved(p);
        }}
        onRemove={open?.kind === "hours" && open.period ? () => remove(open.period!) : undefined}
        onEditExisting={(p) => edit(p.id)}
        onReplace={(p, ids) => replaceExisting(p, ids)}
      />
      <HolidaysModal isOpen={open?.kind === "holidays"} onClose={() => setOpen(null)} periods={periods} kept={kept} ctx={modalCtx} onSave={(next) => {
          commit(next);
          saved(null);
        }} />
      <HolidayEditModal
        isOpen={open?.kind === "holiday"}
        onClose={() => setOpen(null)}
        period={open?.kind === "holiday" ? open.period : null}
        ctx={modalCtx}
        onSave={(p) => {
          commit(upsertArrangement(periods, p, ctx.timezone));
          reveal(p);
          saved(p);
        }}
        onRemove={() => (open?.kind === "holiday" && !open.isNew ? remove(open.period) : setOpen(null))}
      />
      <SavedDialog
        isOpen={confirm !== null && !overlapOpen && !open && !dialog}
        justId={confirm?.justId ?? null}
        periods={periods}
        holidays={ctx.holidays}
        onClose={() => setConfirm(null)}
        onAddMore={() => {
          setConfirm(null);
          setOpen({ kind: "add" });
        }}
        onSend={() => {
          setConfirm(null);
          startReview();
        }}
      />
      {dialog === "review" && (
        <ReviewDialog sync={sync} ctx={ctx} reference={initial.reference} hasSubmitted={Boolean(submitted)} revisionNumber={submitted?.revisionNumber ?? 0} idemRef={idem} validationCtx={validationCtx} onClose={() => { setLeftReview(true); setDialog(null); }} onEdit={editFromReview} onSubmitted={onSubmitted} />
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

      <Welcome isOpen={tour.welcome} onShow={tour.startMain} onSkip={tour.skipWelcome} />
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
