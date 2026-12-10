"use client";

import { CalendarPlus, Check, Clock, Ellipsis, History, PhoneIncoming, Save, X } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { markAppliedAction, publishPlanAction, saveHoursAction } from "@/app/app/our-hours/actions";
import { HolidayEditModal, HolidaysModal, HoursModal, ShutdownModal, type ModalCtx } from "@/app/portal/arrangement-modals";
import { OverlapDialog } from "@/app/portal/overlap-dialog";
import { usePortalDraft } from "@/app/portal/use-draft";
import { MonthCalendar } from "@/components/portal/calendar/month-calendar";
import { AddArrangementsModal } from "@/components/portal/workspace/add-arrangements-modal";
import type { CalendarSelection } from "@/components/portal/workspace/contracts";
import { CallsEditor } from "@/components/shared/arrangement-editors/calls-editor";
import { GreetingEditor, useGreetingTemplateSync, type GreetingCtx } from "@/components/shared/arrangement-editors/greeting-editor";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { arrangementTitle, deriveOperation, reconcileHolidays, upsertArrangement } from "@/lib/portal/arrangements";
import { monthOf } from "@/lib/portal/calendar-model";
import { findOverlap } from "@/lib/portal/overlap";
import { holidayPeriod, type TradingDay } from "@/lib/portal/presets";
import { needsGreeting, type Draft, type Period, type ValidationIssue } from "@/lib/portal/schema";
import type { OwnPlanState } from "@/lib/staff/own-hours";
import { OWN_STATUS_LABEL, ownStatuses, planDiffers, isEmptyPlan, type OwnHoursRow } from "@/lib/staff/own-hours-logic";
import { formatInstant, formatTime } from "@/lib/time";
import { EditHoursModal, WEEKDAY_NAMES } from "./hours-modal";
import { OurDetailsPanel } from "./details-panel";
import { HistoryModal, type RevisionItem } from "./history-modal";

type Open =
  | { kind: "add" }
  | { kind: "shutdown"; period: Period | null; range?: { start: string; end: string } }
  | { kind: "hours"; period: Period | null; day?: string }
  | { kind: "holidays" }
  | { kind: "holiday"; period: Period; isNew: boolean }
  | { kind: "weekly" }
  | { kind: "calls" }
  | { kind: "history" }
  | { kind: "apply" }
  | null;
type Toast = { text: string; undo?: () => void };

const subscribeDesktop = (cb: () => void) => {
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const isDesktopNow = () => window.matchMedia("(min-width: 1024px)").matches;

const AUDIO = { urlFor: (id: string) => `/api/staff/own-greeting-audio?id=${encodeURIComponent(id)}`, upload: { endpoint: "/api/staff/own-greeting-audio", removeEndpoint: "/api/staff/own-greeting-audio/remove" } };
const STEP_LABEL: Record<number, string> = { 1: "Dates", 2: "Incoming calls", 3: "Greeting", 4: "Details" };
const SAVE_TEXT: Record<string, string> = { idle: "", saving: "Saving draft…", saved: "Draft saved", error: "Couldn't save the draft. Retrying…", offline: "Offline. The draft will save when you reconnect.", conflict: "Someone else changed this." };

type Rev = { revisionNumber: number; savedAt: string; savedByName: string | null; draft: Draft };

export function OurHoursWorkspace({ plan, revisions: initialRevisions, tzLabel }: { plan: OwnPlanState; revisions: RevisionItem[]; tzLabel: string }) {
  const { canEdit, timezone, today, holidays } = plan;
  const sync = usePortalDraft(plan.draft, plan.version, "/api/staff/own-plan/draft");
  const { draft, setDraft } = sync;
  const [hours, setHours] = useState<TradingDay[]>(plan.hours);
  const [latest, setLatest] = useState<Rev | null>(plan.latest);
  const [applied, setApplied] = useState<{ revision: number; at: string | null; byName: string | null; draft: Draft | null } | null>(plan.applied ? { ...plan.applied, draft: plan.appliedRevision?.draft ?? null } : null);
  const [revisions, setRevisions] = useState(initialRevisions);
  const [month, setMonth] = useState(() => {
    const next = plan.draft.periods.filter((p) => p.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    return monthOf(next && next.startDate > today ? next.startDate : today);
  });
  const [selection, setSelection] = useState<CalendarSelection>({ kind: "none" });
  const [open, setOpen] = useState<Open>(null);
  const [overlapOpen, setOverlapOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: string; issues?: ValidationIssue[]; conflict?: boolean } | null>(null);
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktopNow, () => true);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 10_000 : 7_000);
    return () => clearTimeout(t);
  }, [toast]);

  const periods = draft.periods;
  const kept = draft.keptHolidays;
  const hasUnsaved = latest ? planDiffers(draft, latest.draft) : !isEmptyPlan(draft);
  const latestApplied = Boolean(latest && applied && applied.revision >= latest.revisionNumber);
  const appliedDraft = applied ? (latest && applied.revision === latest.revisionNumber ? latest.draft : applied.draft) : null;
  const statuses = useMemo(() => ownStatuses(periods, latest?.draft.periods ?? null, appliedDraft?.periods ?? null), [periods, latest, appliedDraft]);
  const issueFor = (path: string) => problem?.issues?.find((i) => i.path === path)?.message ?? null;

  const modalCtx: ModalCtx = { businessName: plan.companyName, timezone, today, tzLabel, holidays, tradingHours: hours };

  function commit(next: Period[], nextKept: Period[] = kept) {
    const r = reconcileHolidays(next, nextKept, timezone);
    setDraft((d) => ({ ...d, periods: r.periods, keptHolidays: r.kept, operation: deriveOperation(r.periods, d.customHours) }));
    setOpen(null);
    if (findOverlap(r.periods, timezone)) setOverlapOpen(true);
  }
  /** The new dates overlapped existing records: remove those and add the new one in their place. */
  function replaceExisting(p: Period, removeIds: string[], alsoClosed: Period[] = []) {
    const removed = periods.filter((x) => removeIds.includes(x.id));
    const nextKept = kept.filter((k) => !removed.some((x) => x.holidayId && x.holidayId === k.holidayId));
    commit([...upsertArrangement(periods.filter((x) => !removeIds.includes(x.id)), p, timezone), ...alsoClosed], nextKept);
  }
  function remove(p: Period) {
    const snapshot = { periods, kept };
    commit(
      periods.filter((x) => x.id !== p.id),
      kept.filter((x) => !p.holidayId || x.holidayId !== p.holidayId),
    );
    setSelection({ kind: "none" });
    setToast({
      text: `Removed ${arrangementTitle(p, holidays)}.`,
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
    const h = holidays.find((x) => x.id === holidayId);
    if (h) setOpen({ kind: "holiday", period: holidayPeriod(h, () => crypto.randomUUID()), isNew: true });
  }
  function startAdd(kind: "shutdown" | "holidays" | "hours") {
    const range = selection.kind === "range" ? { start: selection.start, end: selection.end } : selection.kind === "date" ? { start: selection.date, end: selection.date } : undefined;
    if (kind === "holidays") setOpen({ kind: "holidays" });
    else if (kind === "shutdown") setOpen({ kind: "shutdown", period: null, range });
    else setOpen({ kind: "hours", period: null, day: range?.start });
  }
  const others = (id?: string) => periods.filter((p) => p.id !== id);

  async function saveHours(rows: OwnHoursRow[]): Promise<string | null> {
    const r = await saveHoursAction(rows);
    if (!r.ok) return r.error;
    setHours(rows.filter((x) => x.isClosed || x.opens).map((x) => ({ weekday: x.weekday, isClosed: x.isClosed, opens: x.opens, closes: x.closes })));
    setToast({ text: "Normal hours saved." });
    return null;
  }

  async function publish() {
    sync.cancelPendingSave();
    setBusy(true);
    setProblem(null);
    const r = await publishPlanAction(sync.draftRef.current, sync.versionRef.current, "");
    setBusy(false);
    if (r.ok) {
      adoptVersion(sync.versionRef, r.version);
      sync.setSaveState("saved");
      const d = sync.draftRef.current;
      setLatest({ revisionNumber: r.revisionNumber, savedAt: r.savedAt, savedByName: "You", draft: d });
      setRevisions((rs) => [{ revisionNumber: r.revisionNumber, savedAt: r.savedAt, savedByName: "You", note: null, arrangements: d.periods.length }, ...rs]);
      setToast({ text: "Arrangements saved. They haven't been applied in Maxo yet." });
    } else {
      setProblem({ error: r.error, issues: r.issues, conflict: Boolean(r.conflict) });
    }
  }

  async function markApplied() {
    if (!latest) return;
    setBusy(true);
    const r = await markAppliedAction(latest.revisionNumber);
    setBusy(false);
    setOpen(null);
    if (r.ok) {
      setApplied({ revision: latest.revisionNumber, at: new Date().toISOString(), byName: "You", draft: latest.draft });
      setToast({ text: `Version ${latest.revisionNumber} recorded as applied in Maxo.` });
    } else setProblem({ error: r.error });
  }

  const panel = (
    <OurDetailsPanel
      draft={draft}
      holidays={holidays}
      statuses={statuses}
      selection={selection}
      timezone={timezone}
      today={today}
      canEdit={canEdit}
      onAddShutdown={(range) => setOpen({ kind: "shutdown", period: null, range })}
      onAddHours={(range) => setOpen({ kind: "hours", period: null, day: range?.start })}
      onConfigureHoliday={configureHoliday}
      onEdit={edit}
      onEditCalls={() => setOpen({ kind: "calls" })}
      onClear={() => setSelection({ kind: "none" })}
    />
  );

  const saveText = SAVE_TEXT[sync.saveState];
  const appliedNote = applied ? (latestApplied ? `Version ${applied.revision} applied in Maxo${applied.at ? ` on ${formatInstant(applied.at, timezone)}` : ""}${applied.byName ? ` by ${applied.byName}` : ""}` : `Version ${applied.revision} is the latest applied in Maxo`) : null;
  const status = hasUnsaved ? { tone: "warning" as const, text: "Unsaved changes" } : latest ? (latestApplied ? { tone: "success" as const, text: "Applied in Maxo" } : { tone: "info" as const, text: "Saved, not applied" }) : { tone: "neutral" as const, text: "Nothing saved yet" };

  const actions = (
    <>
      {canEdit ? (
        <>
          <Button variant="secondary" size="sm" leadingIcon={<Clock aria-hidden />} onPress={() => setOpen({ kind: "weekly" })}>
            Edit normal hours
          </Button>
          <Button variant="secondary" size="sm" leadingIcon={<CalendarPlus aria-hidden />} onPress={() => setOpen({ kind: "add" })}>
            Add arrangements
          </Button>
          <Button variant="primary" size="sm" leadingIcon={<Save aria-hidden />} isPending={busy} isDisabled={!hasUnsaved || sync.saveState === "saving" || sync.saveState === "conflict"} onPress={publish}>
            Save arrangements
          </Button>
          {latest && !hasUnsaved && !latestApplied && (
            <Button variant="secondary" size="sm" leadingIcon={<Check aria-hidden />} onPress={() => setOpen({ kind: "apply" })}>
              Mark applied in Maxo
            </Button>
          )}
          <MenuTrigger>
            <IconButton variant="secondary" size="sm" aria-label="More">
              <Ellipsis />
            </IconButton>
            <Menu onAction={(key) => setOpen({ kind: key === "calls" ? "calls" : "history" })}>
              <MenuItem id="calls" icon={<PhoneIncoming aria-hidden />}>Incoming calls and greeting</MenuItem>
              <MenuItem id="history" icon={<History aria-hidden />}>History</MenuItem>
            </Menu>
          </MenuTrigger>
        </>
      ) : (
        <>
          <Button variant="secondary" size="sm" leadingIcon={<Clock aria-hidden />} onPress={() => setOpen({ kind: "weekly" })}>
            Normal hours
          </Button>
          <Button variant="secondary" size="sm" leadingIcon={<History aria-hidden />} onPress={() => setOpen({ kind: "history" })}>
            History
          </Button>
        </>
      )}
    </>
  );

  return (
    <>
      <PageHeader
        title="Our opening hours"
        description={<span className="hidden sm:inline">Manage TranTech&apos;s business hours and holiday phone arrangements.</span>}
        actions={actions}
        meta={
          <>
            <StatusBadge tone={status.tone}>{status.text}</StatusBadge>
            {appliedNote && <span className="text-sm text-fg-muted">{appliedNote}</span>}
            {saveText && <span className="text-sm text-fg-muted" role="status">{saveText}</span>}
            {!canEdit && <span className="text-sm text-fg-muted">View only</span>}
          </>
        }
      />

      {sync.conflict && (
        <Alert tone="warning" title="Someone else changed these arrangements" className="mb-4" actions={<div className="flex gap-2"><Button size="sm" onPress={() => sync.loadLatest()}>Load their version</Button><Button size="sm" variant="ghost" onPress={() => sync.keepMine()}>Keep my version</Button></div>}>
          Your latest edits weren&apos;t saved. Load the newest version, then redo them.
        </Alert>
      )}
      {problem && (
        <Alert tone="error" title={problem.error} className="mb-4" onDismiss={() => setProblem(null)}>
          {problem.issues && (
            <ul className="list-disc pl-5">
              {problem.issues.map((i, k) => (
                <li key={k}>
                  {STEP_LABEL[i.step]}: {i.message}
                </li>
              ))}
            </ul>
          )}
          {problem.conflict && <p>Reload the page to see the latest version.</p>}
        </Alert>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <MonthCalendar month={month} onMonthChange={setMonth} today={today} timezone={timezone} periods={periods} holidays={holidays} statuses={statuses} selection={selection} onSelect={setSelection} onAddRange={canEdit ? (start, end) => setOpen({ kind: "shutdown", period: null, range: { start, end } }) : undefined} />
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-fg-secondary" aria-label="Calendar key">
            <li>Dashed outline: {OWN_STATUS_LABEL.draft} (not saved)</li>
            <li>Filled: {OWN_STATUS_LABEL.requested} (not applied in Maxo)</li>
            <li>Green: {OWN_STATUS_LABEL.confirmed}</li>
            <li>Times are in {tzLabel}</li>
          </ul>
        </div>
        <div className="flex flex-col gap-4">
          {desktop && <Panel bodyClassName="p-4">{panel}</Panel>}
          <Panel title="Normal hours" bodyClassName="px-5 pb-5 pt-group">
            {hours.length === 0 ? (
              <p className="text-sm text-fg-secondary">Not configured yet.</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                {WEEKDAY_NAMES.map((n, i) => {
                  const h = hours.find((x) => x.weekday === i);
                  return (
                    <li key={n} className="flex justify-between gap-3">
                      <span className="text-fg-secondary">{n}</span>
                      <span className="text-fg">{!h ? "Not set" : h.isClosed || !h.opens || !h.closes ? "Closed" : `${formatTime(h.opens.slice(0, 5))} – ${formatTime(h.closes.slice(0, 5))}`}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            {periods.some((p) => p.endDate >= today) && (
              <p className="mt-3 border-t border-line pt-3 text-sm text-fg-secondary">
                Exceptions: {periods.filter((p) => p.endDate >= today).length} upcoming {periods.filter((p) => p.endDate >= today).length === 1 ? "arrangement" : "arrangements"} change these hours.
              </p>
            )}
          </Panel>
        </div>
      </div>

      {!desktop && selection.kind !== "none" && (
        <Modal isOpen onOpenChange={(o) => !o && setSelection({ kind: "none" })} title="Details">
          {panel}
        </Modal>
      )}

      <AddArrangementsModal isOpen={open?.kind === "add"} onClose={() => setOpen((o) => (o?.kind === "add" ? null : o))} onChoose={startAdd} />
      <ShutdownModal
        isOpen={open?.kind === "shutdown"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "shutdown" ? open.period : null}
        suggested={open?.kind === "shutdown" && !open.period && open.range ? { first: open.range.start, last: open.range.end, closeAt: null, resumeAt: null } : null}
        others={others(open?.kind === "shutdown" ? open.period?.id : undefined)}
        ctx={modalCtx}
        onSave={(p, alsoClosed) => commit([...upsertArrangement(periods, p, timezone), ...alsoClosed])}
        onRemove={open?.kind === "shutdown" && open.period ? () => remove(open.period!) : undefined}
        onEditExisting={(p) => edit(p.id)}
        onReplace={(p, alsoClosed, ids) => replaceExisting(p, ids, alsoClosed)}
      />
      <HoursModal
        isOpen={open?.kind === "hours"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "hours" ? open.period : null}
        defaultDay={(open?.kind === "hours" && open.day) || today}
        others={others(open?.kind === "hours" ? open.period?.id : undefined)}
        ctx={modalCtx}
        onSave={(p) => commit(upsertArrangement(periods, p, timezone))}
        onRemove={open?.kind === "hours" && open.period ? () => remove(open.period!) : undefined}
        onEditExisting={(p) => edit(p.id)}
        onReplace={(p, ids) => replaceExisting(p, ids)}
      />
      <HolidaysModal isOpen={open?.kind === "holidays"} onClose={() => setOpen(null)} periods={periods} kept={kept} ctx={modalCtx} onSave={(next) => commit(next)} />
      <HolidayEditModal
        isOpen={open?.kind === "holiday"}
        onClose={() => setOpen(null)}
        period={open?.kind === "holiday" ? open.period : null}
        ctx={modalCtx}
        onSave={(p) => commit(upsertArrangement(periods, p, timezone))}
        onRemove={() => (open?.kind === "holiday" && !open.isNew ? remove(open.period) : setOpen(null))}
      />
      <OverlapDialog isOpen={overlapOpen} onOpenChange={setOverlapOpen} periods={periods} timezone={timezone} onApply={(next) => setDraft((d) => ({ ...d, periods: next }))} />

      <EditHoursModal isOpen={open?.kind === "weekly" && canEdit} onClose={() => setOpen(null)} hours={hours} tzLabel={tzLabel} onSave={saveHours} />
      {open?.kind === "weekly" && !canEdit && (
        <Modal isOpen onOpenChange={() => setOpen(null)} title="Normal hours" description={`Times are in ${tzLabel}. View only.`}>
          <p className="text-sm text-fg-secondary">{hours.length === 0 ? "Not configured yet." : "See the Normal hours panel."}</p>
        </Modal>
      )}
      <Modal isOpen={open?.kind === "calls" && canEdit} onOpenChange={(o) => !o && setOpen(null)} size="lg" title="Incoming calls and greeting" description="What callers get when we're closed. Changes autosave as a draft; press Save arrangements to keep them.">
        {open?.kind === "calls" && (
          <CallsBody
            draft={draft}
            setDraft={setDraft}
            setDraftSilent={sync.setDraftSilent}
            issueFor={issueFor}
            ctx={{ businessName: plan.companyName, timezone, holidayName: "", defaultTemplateId: null, templates: plan.templates, previousGreeting: null, tradingHours: hours, holidays }}
            onClose={() => setOpen(null)}
          />
        )}
      </Modal>
      <HistoryModal isOpen={open?.kind === "history"} onClose={() => setOpen(null)} revisions={revisions} appliedRevision={applied?.revision ?? null} timezone={timezone} holidays={holidays} />
      <Modal
        isOpen={open?.kind === "apply"}
        onOpenChange={(o) => !o && setOpen(null)}
        title="Mark as applied in Maxo?"
        description="This app never changes the phone system itself."
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              Cancel
            </Button>
            <Button variant="primary" isPending={busy} onPress={markApplied}>
              Yes, it&apos;s configured
            </Button>
          </>
        )}
      >
        <p className="text-sm text-fg-secondary">Only confirm this once a technician has set up version {latest?.revisionNumber} in Maxo by hand. It will be recorded against your name.</p>
      </Modal>

      {toast && (
        <div role="status" aria-live="polite" className="fixed bottom-6 left-1/2 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-lg bg-inverse px-4 py-3 text-sm text-fg-inverse shadow-popover">
          <Check size={16} aria-hidden />
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={toast.undo} className="font-medium underline underline-offset-2">
              Undo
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

function CallsBody({ draft, setDraft, setDraftSilent, issueFor, ctx, onClose }: { draft: Draft; setDraft: (u: (d: Draft) => Draft) => void; setDraftSilent: (u: (d: Draft) => Draft) => void; issueFor: (p: string) => string | null; ctx: GreetingCtx; onClose: () => void }) {
  useGreetingTemplateSync(draft, setDraftSilent, ctx);
  return (
    <div className="flex flex-col gap-section">
      <CallsEditor draft={draft} setDraft={setDraft} issueFor={issueFor} />
      {needsGreeting(draft.callOption ?? undefined) && <GreetingEditor draft={draft} setDraft={setDraft} ctx={ctx} issueFor={issueFor} audio={AUDIO} />}
      <div className="flex justify-end">
        <Button variant="primary" onPress={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}

/** After saving a revision the server holds a newer draft version; tell the autosave hook so it doesn't report a conflict. */
function adoptVersion(ref: { current: number }, version: number) {
  ref.current = version;
}
