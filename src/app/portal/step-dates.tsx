"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CalendarCheck, CalendarDays, Clock, DoorOpen, Plane, Plus } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { LinkButton } from "@/components/ui/link-button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  arrangementErrors,
  arrangementTitle,
  calendarMonths,
  dayStates,
  deriveOperation,
  describeArrangement,
  holidayState,
  sortArrangements,
  timeOptions,
  upsertArrangement,
  type DayState,
} from "@/lib/portal/arrangements";
import { findOverlap, overlappingIds, periodRange } from "@/lib/portal/overlap";
import { holidayPeriod, shutdownPeriod, type HolidayOption, type TradingDay } from "@/lib/portal/presets";
import type { Draft, Period, ValidationIssue } from "@/lib/portal/schema";
import { addDays, formatDate, formatTime } from "@/lib/time";
import { cx } from "@/utils/cx";

export type DatesCtx = {
  businessName: string;
  timezone: string;
  today: string;
  campaign: { name: string; periodStart: string; periodEnd: string };
  holidays: HolidayOption[];
  tradingHours: TradingDay[];
};

type SetDraft = (u: (d: Draft) => Draft) => void;
type Editing = { kind: "shutdown" | "hours"; period: Period; isNew: boolean } | { kind: "holidays" } | null;

const newId = () => crypto.randomUUID();
const EASE = [0.32, 0.72, 0, 1] as const;

/**
 * Step 1: the client adds arrangements (a shutdown, public holidays, different hours) and sees them
 * as a schedule and a calendar. There is no operating-mode question: it is derived from what they add.
 */
export function StepDates({ draft, setDraft, ctx, tzLabel, issueFor, issueStartsWith, onFixOverlap, children }: { draft: Draft; setDraft: SetDraft; ctx: DatesCtx; tzLabel: string; issueFor: (p: string) => string | null; issueStartsWith: (p: string) => ValidationIssue[]; onFixOverlap: () => void; children?: ReactNode }) {
  const reduce = useReducedMotion();
  const t = { duration: reduce ? 0 : 0.22, ease: EASE };
  const [editing, setEditing] = useState<Editing>(null);
  const [notesOpen, setNotesOpen] = useState(() => draft.customHours.trim().length > 0);
  const notesId = useId();

  const isNormal = draft.operation === "normal";
  const periods = draft.periods;
  const upcoming = useMemo(() => ctx.holidays.filter((h) => h.holidayDate >= ctx.today), [ctx.holidays, ctx.today]);
  const clashing = useMemo(() => overlappingIds(periods, ctx.timezone), [periods, ctx.timezone]);
  const marks = useMemo(() => Object.fromEntries(ctx.holidays.map((h) => [h.holidayDate, h.regionalNote ? `${h.name} (${h.regionalNote})` : h.name])), [ctx.holidays]);

  /** Every change to the dates goes through here so the operation always matches them. */
  function commit(next: Period[]) {
    setDraft((d) => ({ ...d, periods: next, operation: deriveOperation(next, d.customHours) }));
    if (findOverlap(next, ctx.timezone)) onFixOverlap();
  }

  function startShutdown() {
    const hasShutdown = periods.some((p) => p.kind === "closed" && !p.holidayId);
    const suggested =
      !hasShutdown && ctx.campaign.periodStart
        ? { ...shutdownPeriod(ctx.campaign.periodStart, ctx.campaign.periodEnd, ctx.tradingHours, ctx.holidays, "", newId), label: "" }
        : { id: newId(), kind: "closed" as const, label: "", holidayId: null, startDate: "", startTime: "17:00", endDate: "", endTime: "08:30", dailyOpen: "", dailyClose: "" };
    setEditing({ kind: "shutdown", period: suggested, isNew: true });
  }
  function startHours() {
    const start = ctx.campaign.periodStart && ctx.campaign.periodStart >= ctx.today ? ctx.campaign.periodStart : ctx.today;
    setEditing({ kind: "hours", isNew: true, period: { id: newId(), kind: "reduced_hours", label: "", holidayId: null, startDate: start, startTime: "", endDate: start, endTime: "", dailyOpen: "09:00", dailyClose: "13:00" } });
  }
  function edit(p: Period) {
    if (p.holidayId) setEditing({ kind: "holidays" });
    else setEditing({ kind: p.kind === "closed" ? "shutdown" : "hours", period: p, isNew: false });
  }

  const actions = [
    { key: "shutdown", icon: <Plane aria-hidden />, title: "Add a holiday shutdown", hint: "Closing for several days in a row.", onPress: startShutdown },
    ...(upcoming.length > 0 ? [{ key: "holidays", icon: <CalendarCheck aria-hidden />, title: "Choose public holidays", hint: "Closed on particular public holidays.", onPress: () => setEditing({ kind: "holidays" }) }] : []),
    { key: "hours", icon: <Clock aria-hidden />, title: "Add different opening hours", hint: "Opening later or closing earlier than usual.", onPress: startHours },
  ];

  if (isNormal) {
    return (
      <div className="flex flex-col gap-section">
        <Alert
          tone="success"
          title={`${ctx.businessName} is open as normal`}
          actions={
            <Button variant="secondary" size="sm" onPress={() => setDraft((d) => ({ ...d, operation: deriveOperation(d.periods, d.customHours) }))}>
              Change my answer
            </Button>
          }
        >
          We&apos;ll leave your phones exactly as they are. Continue to confirm.
        </Alert>
      </div>
    );
  }

  const editor = editing && (
    <motion.div key={editing.kind === "holidays" ? "holidays" : editing.period.id} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={t} className="-mx-1 overflow-hidden px-1">
      <div className="pb-1 pt-1">
        {editing.kind === "holidays" ? (
          <HolidayPicker holidays={upcoming} periods={periods} ctx={ctx} onChange={commit} onDone={() => setEditing(null)} />
        ) : (
          <ArrangementEditor
            key={editing.period.id}
            initial={editing.period}
            isNew={editing.isNew}
            ctx={ctx}
            tzLabel={tzLabel}
            marks={marks}
            others={periods.filter((p) => p.id !== editing.period.id)}
            onSave={(p) => {
              commit(upsertArrangement(periods, p, ctx.timezone).periods);
              setEditing(null);
            }}
            onRemove={() => {
              commit(periods.filter((x) => x.id !== editing.period.id));
              setEditing(null);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </div>
    </motion.div>
  );

  const showCalendar = periods.some((p) => periodRange(p, ctx.timezone));
  return (
    // Phones: one column, calendar straight after the schedule. Large screens: the form on the left and
    // the calendar pinned on the right, so the whole schedule stays in view while editing.
    <div className={cx("flex flex-col gap-section", showCalendar && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:items-start xl:gap-x-16")}>
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-section">
      <section className="order-1 flex flex-col gap-item" aria-label="Add your dates">
        {periods.length === 0 ? (
          <>
            <div className={cx("grid gap-item", !editing && "lg:grid-cols-3")}>
              {actions.map((a) => (
                <ActionTile key={a.key} icon={a.icon} title={a.title} hint={a.hint} onPress={a.onPress} isActive={editing?.kind === a.key} />
              ))}
            </div>
            <AnimatePresence initial={false}>{editor}</AnimatePresence>
            {!editing && (
              <div className="flex flex-col gap-related pt-item">
                <Button variant="ghost" size="md" className="self-start" leadingIcon={<DoorOpen aria-hidden />} onPress={() => setDraft((d) => ({ ...d, operation: "normal" }))}>
                  We&apos;re open as normal — no changes needed
                </Button>
              </div>
            )}
            {issueFor("operation") && <p className="text-sm font-medium text-error-text">{issueFor("operation")}</p>}
            {issueFor("periods") && !issueFor("operation") && <p className="text-sm font-medium text-error-text">{issueFor("periods")}</p>}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold text-fg">Your schedule</h2>
              <p className="text-sm text-fg-muted">
                {periods.length} {periods.length === 1 ? "arrangement" : "arrangements"}
              </p>
            </div>
            <Schedule
              periods={sortArrangements(periods, ctx.timezone)}
              allPeriods={periods}
              holidays={ctx.holidays}
              clashing={clashing}
              issueStartsWith={issueStartsWith}
              editingId={editing && editing.kind !== "holidays" ? editing.period.id : null}
              onEdit={edit}
              renderEditor={(id) => (editing && editing.kind !== "holidays" && editing.period.id === id ? <AnimatePresence initial={false}>{editor}</AnimatePresence> : null)}
            />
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
            <AnimatePresence initial={false}>{editing && (editing.kind === "holidays" || editing.isNew) ? editor : null}</AnimatePresence>
            {!editing && (
              <div className="flex flex-wrap gap-item">
                {actions.map((a) => (
                  <Button key={a.key} variant="secondary" size="md" leadingIcon={<Plus aria-hidden />} onPress={a.onPress}>
                    {a.key === "shutdown" ? "Add a shutdown" : a.key === "holidays" ? "Public holidays" : "Different hours"}
                  </Button>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {(periods.length > 0 || draft.customHours.trim()) && <div className="order-3 flex flex-col gap-section">{children}</div>}

      <section className="order-4 flex max-w-[70ch] flex-col gap-item">
        <div className="flex flex-col items-start gap-related">
          <LinkButton size="sm" aria-expanded={notesOpen} aria-controls={notesId} onPress={() => setNotesOpen((o) => !o)}>
            {draft.customHours.trim() ? "Other details about your hours" : "Anything else about your hours?"}
          </LinkButton>
        </div>
        <AnimatePresence initial={false}>
          {notesOpen && (
            <motion.div id={notesId} key="notes" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={t} className="-mx-1 overflow-hidden px-1">
              <div className="pb-1 pt-related">
                <Textarea
                  label="Other details about your hours (optional)"
                  description="For example: “Open 9–12 on weekdays between Christmas and New Year.”"
                  errorMessage={issueFor("customHours") ?? undefined}
                  value={draft.customHours}
                  onChange={(v) => setDraft((d) => ({ ...d, customHours: v, operation: deriveOperation(d.periods, v) }))}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
      </div>

      {showCalendar && (
        <aside className="order-2 lg:sticky lg:top-6 lg:rounded-md lg:bg-surface lg:p-5 lg:ring-1 lg:ring-inset lg:ring-line" aria-label="Calendar preview">
          <CalendarPreview periods={periods} timezone={ctx.timezone} />
        </aside>
      )}
    </div>
  );
}

/** A large "add" action: one of the three ways to answer the question. */
function ActionTile({ icon, title, hint, onPress, isActive }: { icon: ReactNode; title: string; hint: string; onPress: () => void; isActive?: boolean }) {
  return (
    <AriaButton
      onPress={onPress}
      aria-expanded={isActive}
      className={cx(
        "group flex min-h-16 w-full cursor-default items-center gap-4 rounded-md bg-surface p-4 text-left outline-none ring-1 ring-inset ring-line transition-[box-shadow,background] sm:p-5",
        "data-hovered:bg-subtle data-pressed:bg-muted data-focus-visible:shadow-[inset_0_0_0_1.5px_var(--color-accent),var(--shadow-focus)]",
        isActive && "shadow-[inset_0_0_0_1.5px_var(--color-accent)]",
      )}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text [&_svg]:size-5">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium text-fg">{title}</span>
        <span className="mt-0.5 block text-sm text-fg-secondary">{hint}</span>
      </span>
      <Plus className="size-5 shrink-0 text-fg-muted" aria-hidden />
    </AriaButton>
  );
}

function Schedule({ periods, allPeriods, holidays, clashing, issueStartsWith, editingId, onEdit, renderEditor }: { periods: Period[]; allPeriods: Period[]; holidays: HolidayOption[]; clashing: Set<string>; issueStartsWith: (p: string) => ValidationIssue[]; editingId: string | null; onEdit: (p: Period) => void; renderEditor: (id: string) => ReactNode }) {
  return (
    <ol className="flex flex-col divide-y divide-line-subtle rounded-md bg-surface ring-1 ring-inset ring-line">
      {periods.map((p) => {
        const index = allPeriods.findIndex((x) => x.id === p.id);
        const problem = issueStartsWith(`periods.${index}.`)[0]?.message;
        const { when, detail } = describeArrangement(p);
        const title = arrangementTitle(p, holidays);
        const isEditing = editingId === p.id;
        const month = p.startDate ? new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "short" }).format(new Date(`${p.startDate}T12:00:00Z`)) : "";
        return (
          <li key={p.id} className="px-4 py-3 sm:px-5">
            <div className="flex items-center gap-4">
              <span aria-hidden className={cx("flex w-12 shrink-0 flex-col items-center rounded-sm py-1", p.kind === "closed" ? "bg-accent-soft text-accent-text" : "bg-warning-soft text-warning-text")}>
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
              {!isEditing && (
                <Button variant="ghost" size="sm" className="shrink-0" onPress={() => onEdit(p)}>
                  {p.holidayId ? "Change" : "Edit"}
                  <span className="sr-only"> {title}</span>
                </Button>
              )}
            </div>
            {renderEditor(p.id)}
          </li>
        );
      })}
    </ol>
  );
}

/** A labelled date + time pair. Stacks on phones, sits side by side when there's room. */
function Moment({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-base font-medium text-fg">{legend}</legend>
      <div className="grid gap-item min-[28rem]:grid-cols-[minmax(0,1fr)_11rem]">{children}</div>
    </fieldset>
  );
}

function ArrangementEditor({ initial, isNew, ctx, tzLabel, marks, others, onSave, onRemove, onCancel }: { initial: Period; isNew: boolean; ctx: DatesCtx; tzLabel: string; marks: Record<string, string>; others: Period[]; onSave: (p: Period) => void; onRemove: () => void; onCancel: () => void }) {
  const [p, setP] = useState(initial);
  const [tried, setTried] = useState(false);
  const errors = arrangementErrors(p, { timezone: ctx.timezone, today: ctx.today });
  const valid = Object.keys(errors).length === 0;
  // Missing answers wait until they press save; contradictions (reopening before closing) show straight away.
  const err = (k: keyof typeof errors) => (errors[k] && (tried || !errors[k].startsWith("Choose")) ? errors[k] : undefined);
  const set = (patch: Partial<Period>) => setP((x) => ({ ...x, ...patch }));
  const shutdown = p.kind === "closed";

  // Public holidays this closure takes care of, so the client can see they needn't add them.
  const covered = useMemo(() => {
    if (!shutdown || !valid) return [];
    return ctx.holidays.filter((h) => {
      const s = holidayState(h, [p], ctx.timezone);
      return s.status === "covered";
    });
  }, [shutdown, valid, ctx.holidays, ctx.timezone, p]);
  const days = useMemo(() => {
    const r = valid ? periodRange(p, ctx.timezone) : null;
    return r ? Math.round((r.endsAt.getTime() - r.startsAt.getTime()) / 86_400_000) : null;
  }, [valid, p, ctx.timezone]);

  function save() {
    setTried(true);
    if (valid) onSave(p);
  }

  return (
    <div className="mt-item flex flex-col gap-group rounded-md bg-surface p-4 ring-1 ring-inset ring-accent-soft-border sm:p-5">
      <div>
        <h3 className="text-lg font-semibold text-fg">{shutdown ? (isNew ? "Add a holiday shutdown" : "Change your shutdown") : isNew ? "Add different opening hours" : "Change your hours"}</h3>
        <p className="mt-related max-w-[60ch] text-base text-fg-secondary">{shutdown ? "Tell us when you finish up and when you're back." : "Tell us which days, and the hours you'll be open."}</p>
      </div>

      {shutdown ? (
        <div className="grid gap-group">
          <Moment legend="When are you closing?">
            <DatePicker aria-label="Closing date" min={ctx.today} value={p.startDate} marks={marks} onChange={(v) => set({ startDate: v, endDate: p.endDate && p.endDate >= v ? p.endDate : addDays(v, 1) })} isInvalid={Boolean(err("startDate"))} errorMessage={err("startDate")} />
            <Select aria-label="Closing time" options={timeOptions(p.startTime)} value={p.startTime} onChange={(v) => set({ startTime: v })} errorMessage={err("startTime")} />
          </Moment>
          <Moment legend="When are you reopening?">
            <DatePicker aria-label="Reopening date" min={p.startDate || ctx.today} value={p.endDate} marks={marks} onChange={(v) => set({ endDate: v })} isInvalid={Boolean(err("endDate"))} errorMessage={err("endDate")} />
            <Select aria-label="Reopening time" options={timeOptions(p.endTime)} value={p.endTime} onChange={(v) => set({ endTime: v })} errorMessage={err("endTime")} />
          </Moment>
        </div>
      ) : (
        <div className="grid gap-group">
          <fieldset className="min-w-0">
            <legend className="mb-2 text-base font-medium text-fg">Which days?</legend>
            <div className="grid gap-item min-[28rem]:grid-cols-2">
              <DatePicker label="From" min={ctx.today} value={p.startDate} marks={marks} onChange={(v) => set({ startDate: v, endDate: p.endDate && p.endDate >= v ? p.endDate : v })} isInvalid={Boolean(err("startDate"))} errorMessage={err("startDate")} />
              <DatePicker label="To" min={p.startDate || ctx.today} value={p.endDate} marks={marks} onChange={(v) => set({ endDate: v })} isInvalid={Boolean(err("endDate"))} errorMessage={err("endDate")} />
            </div>
          </fieldset>
          <fieldset className="min-w-0">
            <legend className="mb-2 text-base font-medium text-fg">Open each day</legend>
            <div className="grid gap-item min-[28rem]:grid-cols-2">
              <Select label="From" options={timeOptions(p.dailyOpen)} value={p.dailyOpen} onChange={(v) => set({ dailyOpen: v })} errorMessage={err("dailyOpen")} />
              <Select label="Until" options={timeOptions(p.dailyClose)} value={p.dailyClose} onChange={(v) => set({ dailyClose: v })} errorMessage={err("dailyClose")} />
            </div>
          </fieldset>
        </div>
      )}

      {valid && (
        <div className="flex flex-col gap-item rounded-md bg-subtle p-4">
          <p className="text-sm font-medium text-fg-muted">Preview</p>
          {shutdown ? (
            <ol className="flex flex-col gap-item">
              <PreviewStep n={1} title="Your business closes" detail={moment(p.startDate, p.startTime)} />
              <PreviewStep n={2} title="Holiday phone arrangements on" detail={days !== null && days >= 1 ? `For ${days} ${days === 1 ? "day" : "days"}` : "Until you reopen"} />
              <PreviewStep n={3} title="Your business reopens" detail={`${moment(p.endDate, p.endTime)}. Your phones go back to normal.`} />
            </ol>
          ) : (
            <p className="text-base text-fg">
              {p.startDate === p.endDate ? formatDate(p.startDate, { year: false }) : `${formatDate(p.startDate, { year: false })} to ${formatDate(p.endDate, { year: false })}`}: open {formatTime(p.dailyOpen)} to {formatTime(p.dailyClose)}. Callers outside those hours hear your holiday greeting.
            </p>
          )}
          {covered.length > 0 && <p className="text-sm text-fg-secondary">Also covers {listNames(covered.map((h) => h.name))}, so you don&apos;t need to add {covered.length === 1 ? "it" : "them"} separately.</p>}
          {others.length > 0 && findOverlap([...others.filter((o) => !o.holidayId || !covered.some((h) => h.id === o.holidayId)), p], ctx.timezone) && <p className="text-sm font-medium text-warning-text">This overlaps something already in your schedule. We&apos;ll help you sort it out after you save.</p>}
          <p className="text-sm text-fg-muted">All times are {tzLabel}.</p>
        </div>
      )}

      <div className="flex flex-col-reverse gap-item sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-item">
          <Button variant="ghost" size="md" onPress={onCancel}>
            Cancel
          </Button>
          {!isNew && (
            <Button variant="danger-soft" size="md" onPress={onRemove}>
              Remove
            </Button>
          )}
        </div>
        <Button variant="primary" size="md" className="w-full sm:w-auto" onPress={save}>
          {isNew ? "Add to schedule" : "Save changes"}
        </Button>
      </div>
    </div>
  );
}

function PreviewStep({ n, title, detail }: { n: number; title: string; detail: string }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-surface text-sm font-medium text-fg-secondary ring-1 ring-inset ring-line">
        {n}
      </span>
      <span className="min-w-0">
        <span className="block text-base font-medium text-fg">{title}</span>
        <span className="block text-sm text-fg-secondary">{detail}</span>
      </span>
    </li>
  );
}

function moment(date: string, time: string): string {
  const day = formatDate(date, { year: false });
  return time === "00:00" ? `At the start of ${day}` : `${day} at ${formatTime(time)}`;
}

function listNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function HolidayPicker({ holidays, periods, ctx, onChange, onDone }: { holidays: HolidayOption[]; periods: Period[]; ctx: DatesCtx; onChange: (periods: Period[]) => void; onDone: () => void }) {
  const states = holidays.map((h) => ({ h, s: holidayState(h, periods, ctx.timezone) }));
  const closedCount = states.filter((x) => x.s.status !== "open").length;
  const open = states.filter((x) => x.s.status === "open");
  const headingId = useId();

  const toggle = (h: HolidayOption, on: boolean) => onChange(on ? sortArrangements([...periods, holidayPeriod(h, newId)], ctx.timezone) : periods.filter((p) => p.holidayId !== h.id));
  const selectAll = () => onChange(sortArrangements([...periods, ...open.map((x) => holidayPeriod(x.h, newId))], ctx.timezone));

  return (
    <div className="mt-item flex flex-col gap-group rounded-md bg-surface p-4 ring-1 ring-inset ring-accent-soft-border sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-item">
        <div>
          <h3 id={headingId} className="text-lg font-semibold text-fg">
            Which public holidays are you closed for?
          </h3>
          <p className="mt-related text-base text-fg-secondary">These match {ctx.businessName}&apos;s location. You&apos;re closed all day unless a time is shown.</p>
        </div>
        {open.length > 1 && (
          <LinkButton size="sm" onPress={selectAll}>
            Select all
          </LinkButton>
        )}
      </div>
      <ul aria-labelledby={headingId} className="flex flex-col divide-y divide-line-subtle">
        {states.map(({ h, s }) => (
          <li key={h.id} className="py-3 first:pt-0 last:pb-0">
            <Checkbox isSelected={s.status !== "open"} isDisabled={s.status === "covered"} onChange={(on) => toggle(h, on)} className="items-start [&>span:first-child]:mt-0.5">
              <span className="flex min-w-0 flex-col">
                <span className="text-base font-medium text-fg">{h.name}</span>
                <span className="text-sm text-fg-secondary">
                  {formatDate(h.holidayDate, { year: false })}
                  {h.partDayStart ? ` · from ${formatTime(h.partDayStart.slice(0, 5))}` : ""}
                  {h.regionalNote ? ` · ${h.regionalNote}` : ""}
                </span>
                {s.status === "covered" && <span className="text-sm font-medium text-success-text">Included in your shutdown</span>}
              </span>
            </Checkbox>
          </li>
        ))}
      </ul>
      <div className="flex flex-col-reverse gap-item sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-fg-muted" aria-live="polite">
          {closedCount} of {states.length} closed
        </p>
        <Button variant="primary" size="md" className="w-full sm:w-auto" onPress={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

const DAY_STYLE: Record<DayState, string> = {
  closed: "bg-accent text-fg-inverse",
  closes: "bg-accent-soft text-accent-text ring-1 ring-inset ring-accent/50",
  reduced: "bg-warning-soft text-warning-text",
  reopens: "bg-success-soft text-success-text ring-1 ring-inset ring-success/60",
};
const LEGEND: { state: DayState; label: string }[] = [
  { state: "closed", label: "Closed" },
  { state: "closes", label: "Closes early" },
  { state: "reduced", label: "Different hours" },
  { state: "reopens", label: "Reopens" },
];

/** A visual check of the schedule above. It repeats the list, so screen readers get the list only. */
function CalendarPreview({ periods, timezone }: { periods: Period[]; timezone: string }) {
  const states = useMemo(() => dayStates(periods, timezone), [periods, timezone]);
  const months = useMemo(() => calendarMonths([...states.keys()]), [states]);
  const used = new Set(states.values());
  if (months.length === 0) return null;
  return (
    <section className="flex flex-col gap-item">
      <h2 className="flex items-center gap-2 text-xl font-semibold text-fg lg:text-lg">
        <CalendarDays className="size-5 text-fg-muted" aria-hidden />
        Calendar
      </h2>
      <div aria-hidden className="grid gap-group sm:grid-cols-2 lg:grid-cols-1">
        {months.map((m) => (
          <div key={m.key} className="flex flex-col gap-item">
            <p className="text-base font-medium text-fg">{m.label}</p>
            <div className="grid grid-cols-7 gap-1 text-center">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <span key={i} className="pb-1 text-sm text-fg-muted">
                  {d}
                </span>
              ))}
              {m.cells.map((d, i) => {
                const s = d ? states.get(d) : undefined;
                return (
                  <span key={d ?? `x${i}`} className={cx("tabular flex h-9 items-center justify-center rounded-sm text-sm sm:h-10", d ? (s ? DAY_STYLE[s] : "text-fg-secondary") : "")}>
                    {d ? Number(d.slice(8)) : ""}
                  </span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-group gap-y-related" aria-label="Calendar key">
        {LEGEND.filter((l) => used.has(l.state)).map((l) => (
          <li key={l.state} className="flex items-center gap-2 text-sm text-fg-secondary">
            <span aria-hidden className={cx("size-3 rounded-xs", DAY_STYLE[l.state])} />
            {l.label}
          </li>
        ))}
      </ul>
      <p className="text-sm text-fg-muted">Outside these days, your normal hours and phone setup apply.</p>
    </section>
  );
}
