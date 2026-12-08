"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CalendarCheck, Clock, DoorOpen, Plane, Plus } from "lucide-react";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { Textarea } from "@/components/ui/textarea";
import { arrangementTitle, deriveOperation, describeArrangement, reconcileHolidays, sortArrangements, upsertArrangement, type ShutdownDays } from "@/lib/portal/arrangements";
import { findOverlap, overlappingIds } from "@/lib/portal/overlap";
import type { HolidayOption, TradingDay } from "@/lib/portal/presets";
import type { Draft, Period, ValidationIssue } from "@/lib/portal/schema";
import { cx } from "@/utils/cx";
import { HolidayEditModal, HolidaysModal, HoursModal, ShutdownModal, type ModalCtx } from "./arrangement-modals";
import { ClosurePreview } from "./closure-preview";

export type DatesCtx = {
  businessName: string;
  timezone: string;
  today: string;
  campaign: { name: string; periodStart: string; periodEnd: string };
  holidays: HolidayOption[];
  tradingHours: TradingDay[];
};

type SetDraft = (u: (d: Draft) => Draft) => void;
/** Which dialog is open, and for which arrangement. Only one at a time. */
type Open = { kind: "shutdown"; period: Period | null } | { kind: "hours"; period: Period | null } | { kind: "holidays" } | { kind: "holiday"; period: Period } | null;
type Removed = { title: string; periods: Period[]; kept: Period[] };

const EASE = [0.32, 0.72, 0, 1] as const;

/**
 * Step 1: the client adds arrangements (a shutdown, public holidays, different hours) through
 * focused dialogs and sees them as a schedule plus a read-only calendar. There is no operating-mode
 * question: it is derived from what they add. Every Edit opens that exact arrangement.
 */
export function StepDates({
  draft,
  setDraft,
  ctx,
  tzLabel,
  issueFor,
  issueStartsWith,
  onFixOverlap,
  children,
}: {
  draft: Draft;
  setDraft: SetDraft;
  ctx: DatesCtx;
  tzLabel: string;
  issueFor: (p: string) => string | null;
  issueStartsWith: (p: string) => ValidationIssue[];
  onFixOverlap: () => void;
  children?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const t = { duration: reduce ? 0 : 0.2, ease: EASE };
  const [open, setOpen] = useState<Open>(null);
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [notesOpen, setNotesOpen] = useState(() => draft.customHours.trim().length > 0);
  const notesId = useId();

  const periods = draft.periods;
  const kept = draft.keptHolidays;
  const sorted = useMemo(() => sortArrangements(periods, ctx.timezone), [periods, ctx.timezone]);
  const clashing = useMemo(() => overlappingIds(periods, ctx.timezone), [periods, ctx.timezone]);
  const hasHolidays = ctx.holidays.some((h) => h.holidayDate >= ctx.today);
  const modalCtx: ModalCtx = {
    businessName: ctx.businessName,
    timezone: ctx.timezone,
    today: ctx.today,
    tzLabel,
    holidays: ctx.holidays,
    tradingHours: ctx.tradingHours,
  };

  // The undo offer fades after a short while; the removal itself is already saved.
  useEffect(() => {
    if (!removed) return;
    const id = setTimeout(() => setRemoved(null), 10_000);
    return () => clearTimeout(id);
  }, [removed]);

  /** Every change to the dates goes through here, so holidays, the operation and overlaps stay right. */
  function commit(next: Period[], nextKept: Period[] = kept) {
    // Any newer change makes an older undo snapshot stale.
    setRemoved(null);
    const r = reconcileHolidays(next, nextKept, ctx.timezone);
    setDraft((d) => ({
      ...d,
      periods: r.periods,
      keptHolidays: r.kept,
      operation: deriveOperation(r.periods, d.customHours),
    }));
    setOpen(null);
    if (findOverlap(r.periods, ctx.timezone)) onFixOverlap();
  }
  function remove(p: Period) {
    const snapshot = {
      title: arrangementTitle(p, ctx.holidays),
      periods,
      kept,
    };
    commit(
      periods.filter((x) => x.id !== p.id),
      kept.filter((x) => x.holidayId !== p.holidayId || !p.holidayId),
    );
    setRemoved(snapshot);
  }
  function undo() {
    if (!removed) return;
    commit(removed.periods, removed.kept);
  }
  function edit(p: Period) {
    if (p.holidayId) setOpen({ kind: "holiday", period: p });
    else setOpen(p.kind === "closed" ? { kind: "shutdown", period: p } : { kind: "hours", period: p });
  }

  // A first shutdown starts on the campaign's typical closed days, so many clients just confirm it.
  const hasShutdown = periods.some((p) => p.kind === "closed" && !p.holidayId);
  const suggested: ShutdownDays | null =
    !hasShutdown && ctx.campaign.periodStart && ctx.campaign.periodEnd >= ctx.today
      ? {
          first: ctx.campaign.periodStart < ctx.today ? ctx.today : ctx.campaign.periodStart,
          last: ctx.campaign.periodEnd,
          closeAt: null,
          resumeAt: null,
        }
      : null;
  const defaultDay = ctx.campaign.periodStart && ctx.campaign.periodStart >= ctx.today ? ctx.campaign.periodStart : ctx.today;

  const actions = [
    {
      key: "shutdown",
      icon: <Plane aria-hidden />,
      title: "Add shutdown",
      hint: "Close for one or more days",
      onPress: () => setOpen({ kind: "shutdown", period: null }),
      primary: true,
    },
    ...(hasHolidays
      ? [
          {
            key: "holidays",
            icon: <CalendarCheck aria-hidden />,
            title: "Add public holidays",
            hint: "Choose the public holidays you're closed",
            onPress: () => setOpen({ kind: "holidays" }),
            primary: false,
          },
        ]
      : []),
    {
      key: "hours",
      icon: <Clock aria-hidden />,
      title: "Change opening hours",
      hint: "Open late or close early",
      onPress: () => setOpen({ kind: "hours", period: null }),
      primary: false,
    },
  ];

  const dialogs = (
    <>
      <ShutdownModal
        isOpen={open?.kind === "shutdown"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "shutdown" ? open.period : null}
        suggested={suggested}
        others={periods.filter((p) => !(open?.kind === "shutdown" && open.period && p.id === open.period.id))}
        ctx={modalCtx}
        onSave={(p, alsoClosed) => commit([...upsertArrangement(periods, p, ctx.timezone), ...alsoClosed])}
        onRemove={open?.kind === "shutdown" && open.period ? () => remove(open.period!) : undefined}
      />
      <HoursModal
        isOpen={open?.kind === "hours"}
        onClose={() => setOpen(null)}
        initial={open?.kind === "hours" ? open.period : null}
        defaultDay={defaultDay}
        others={periods.filter((p) => !(open?.kind === "hours" && open.period && p.id === open.period.id))}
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
        onRemove={() => open?.kind === "holiday" && remove(open.period)}
      />
    </>
  );

  if (draft.operation === "normal") {
    return (
      <Alert
        tone="success"
        title={`${ctx.businessName} is open as normal`}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onPress={() =>
              setDraft((d) => ({
                ...d,
                operation: deriveOperation(d.periods, d.customHours),
              }))
            }
          >
            Change my answer
          </Button>
        }
      >
        We&apos;ll leave your phones exactly as they are. Continue to confirm.
      </Alert>
    );
  }

  const undoBar = (
    <AnimatePresence initial={false}>
      {removed && (
        <motion.div key="undo" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={t}>
          <Alert
            tone="info"
            size="sm"
            title={`Removed ${removed.title}.`}
            actions={
              <Button variant="secondary" size="sm" onPress={undo}>
                Undo
              </Button>
            }
          />
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (periods.length === 0) {
    return (
      <div className="flex flex-col gap-section">
        <section className="flex flex-col gap-item" aria-label="Add your dates">
          {undoBar}
          <div className="grid gap-item lg:grid-cols-3">
            {actions.map((a) => (
              <ActionTile key={a.key} icon={a.icon} title={a.title} hint={a.hint} onPress={a.onPress} primary={a.primary} />
            ))}
          </div>
          <Button variant="ghost" size="md" className="h-auto self-start whitespace-normal py-2 text-left" leadingIcon={<DoorOpen aria-hidden />} onPress={() => setDraft((d) => ({ ...d, operation: "normal" }))}>
            We&apos;re open as normal — no changes needed
          </Button>
          {issueFor("operation") && <p className="text-sm font-medium text-error-text">{issueFor("operation")}</p>}
          {issueFor("periods") && !issueFor("operation") && <p className="text-sm font-medium text-error-text">{issueFor("periods")}</p>}
        </section>
        <Notes draft={draft} setDraft={setDraft} isOpen={notesOpen} onToggle={() => setNotesOpen((o) => !o)} id={notesId} issueFor={issueFor} t={t} />
        {dialogs}
      </div>
    );
  }

  return (
    // Large screens: the schedule on the left, the read-only calendar pinned on the right.
    // Phones: one column, with the calendar (collapsed) straight after the schedule.
    <div className="flex flex-col gap-section lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:items-start xl:gap-x-16">
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-section">
        <section className="order-1 flex flex-col gap-item" aria-labelledby="schedule-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="schedule-heading" className="text-xl font-semibold text-fg">
              Your schedule
            </h2>
            <p className="text-sm text-fg-muted">
              {periods.length} {periods.length === 1 ? "arrangement" : "arrangements"}
            </p>
          </div>
          {undoBar}
          <Schedule periods={sorted} allPeriods={periods} holidays={ctx.holidays} clashing={clashing} issueStartsWith={issueStartsWith} onEdit={edit} />
          {clashing.size > 0 && (
            <Alert
              tone={issueFor("periods") ? "error" : "warning"}
              title="Some of these dates overlap"
              actions={
                <Button variant="secondary" size="sm" onPress={onFixOverlap}>
                  Fix it for me
                </Button>
              }
            >
              Each day can only be covered once. We can sort it out in one click.
            </Alert>
          )}
          {clashing.size === 0 && issueFor("periods") && <p className="text-sm font-medium text-error-text">{issueFor("periods")}</p>}
          <div className="flex flex-wrap gap-item pt-related">
            {actions.map((a) => (
              <Button key={a.key} variant="secondary" size="md" leadingIcon={<Plus aria-hidden />} onPress={a.onPress}>
                {a.title}
              </Button>
            ))}
          </div>
        </section>

        {children && <div className="order-3 flex flex-col gap-section">{children}</div>}
        <div className="order-4">
          <Notes draft={draft} setDraft={setDraft} isOpen={notesOpen} onToggle={() => setNotesOpen((o) => !o)} id={notesId} issueFor={issueFor} t={t} />
        </div>
      </div>

      <aside className="order-2 lg:sticky lg:top-6" aria-label="Closure calendar">
        <ClosurePreview periods={periods} timezone={ctx.timezone} />
      </aside>
      {dialogs}
    </div>
  );
}

/** A large "add" action, used when nothing has been added yet. */
function ActionTile({ icon, title, hint, onPress, primary }: { icon: ReactNode; title: string; hint: string; onPress: () => void; primary?: boolean }) {
  return (
    <AriaButton
      onPress={onPress}
      className={cx(
        "group flex min-h-16 w-full cursor-default items-center gap-4 rounded-md bg-surface p-4 text-left outline-none ring-1 ring-inset transition-[box-shadow,background] sm:p-5",
        primary ? "ring-accent-soft-border" : "ring-line",
        "data-hovered:bg-subtle data-pressed:bg-muted data-focus-visible:shadow-[inset_0_0_0_1.5px_var(--color-accent),var(--shadow-focus)]",
      )}
    >
      <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-[10px] [&_svg]:size-5", primary ? "bg-accent text-fg-inverse" : "bg-accent-soft text-accent-text")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium text-fg">{title}</span>
        <span className="mt-0.5 block text-sm text-fg-secondary">{hint}</span>
      </span>
      <Plus className="size-5 shrink-0 text-fg-muted" aria-hidden />
    </AriaButton>
  );
}

function Schedule({
  periods,
  allPeriods,
  holidays,
  clashing,
  issueStartsWith,
  onEdit,
}: {
  periods: Period[];
  allPeriods: Period[];
  holidays: HolidayOption[];
  clashing: Set<string>;
  issueStartsWith: (p: string) => ValidationIssue[];
  onEdit: (p: Period) => void;
}) {
  const reduce = useReducedMotion();
  return (
    <ol className="flex flex-col divide-y divide-line-subtle rounded-md bg-surface ring-1 ring-inset ring-line">
      <AnimatePresence initial={false}>
        {periods.map((p) => {
          const index = allPeriods.findIndex((x) => x.id === p.id);
          const problem = issueStartsWith(`periods.${index}.`)[0]?.message;
          const { when, detail } = describeArrangement(p);
          const title = arrangementTitle(p, holidays);
          const month = p.startDate
            ? new Intl.DateTimeFormat("en-AU", {
                timeZone: "UTC",
                month: "short",
              }).format(new Date(`${p.startDate}T12:00:00Z`))
            : "";
          return (
            <motion.li
              key={p.id}
              layout={reduce ? false : "position"}
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.18, ease: EASE }}
              className="flex items-center gap-4 px-4 py-3 sm:px-5"
            >
              <span
                aria-hidden
                className={cx("flex w-12 shrink-0 flex-col items-center rounded-sm py-1", p.kind === "closed" ? "bg-accent-soft text-accent-text" : "bg-warning-soft text-warning-text")}
              >
                <span className="text-xs font-medium">{month}</span>
                <span className="tabular text-xl font-semibold leading-tight">{p.startDate ? Number(p.startDate.slice(8)) : "–"}</span>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-base font-medium text-fg">{title}</p>
                <p className="text-sm text-fg-secondary">{when}</p>
                {detail && <p className="text-sm text-fg-secondary">{detail}</p>}
                {problem && <p className="mt-related text-sm font-medium text-error-text">{problem}</p>}
                {!problem && clashing.has(p.id) && <p className="mt-related text-sm font-medium text-warning-text">Overlaps another arrangement</p>}
              </div>
              <Button variant="secondary" size="sm" className="shrink-0" onPress={() => onEdit(p)}>
                Edit<span className="sr-only"> {title}</span>
              </Button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}

function Notes({
  draft,
  setDraft,
  isOpen,
  onToggle,
  id,
  issueFor,
  t,
}: {
  draft: Draft;
  setDraft: SetDraft;
  isOpen: boolean;
  onToggle: () => void;
  id: string;
  issueFor: (p: string) => string | null;
  t: { duration: number; ease: typeof EASE };
}) {
  return (
    <section className="flex max-w-[70ch] flex-col gap-item">
      <LinkButton size="sm" className="self-start" aria-expanded={isOpen} aria-controls={id} onPress={onToggle}>
        {draft.customHours.trim() ? "Other details about your hours" : "Anything else about your hours?"}
      </LinkButton>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            id={id}
            key="notes"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={t}
            className="-mx-1 overflow-hidden px-1"
          >
            <div className="pb-1 pt-related">
              <Textarea
                label="Other details about your hours (optional)"
                description="For example: “Open 9–12 on weekdays between Christmas and New Year.”"
                errorMessage={issueFor("customHours") ?? undefined}
                value={draft.customHours}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    customHours: v,
                    operation: deriveOperation(d.periods, v),
                  }))
                }
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
