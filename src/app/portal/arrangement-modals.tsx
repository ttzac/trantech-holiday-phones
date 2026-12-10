"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { DatePicker } from "@/components/ui/date-picker";
import { LinkButton } from "@/components/ui/link-button";
import { Modal } from "@/components/ui/modal";
import { RangePicker, type IsoRange } from "@/components/ui/range-picker";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { daysFromShutdown, holidayState, nextNormalDay, shutdownDaysError, shutdownFromDays, timeOptions, usualHours, type ShutdownDays } from "@/lib/portal/arrangements";
import { overlappingWith, periodName, periodRange } from "@/lib/portal/overlap";
import { describePeriod, holidayPeriod, type HolidayOption, type TradingDay } from "@/lib/portal/presets";
import type { Period } from "@/lib/portal/schema";
import { addDays, daysBetween, formatDate, formatShortDate, formatTime } from "@/lib/time";
import { cx } from "@/utils/cx";

/**
 * The focused dialogs behind every "add" and "edit" on step 1. Each works on its own copy and
 * only hands back a finished arrangement when the client presses the primary button, so Cancel
 * (or closing the dialog) always leaves the saved schedule untouched.
 */

export type ModalCtx = {
  guided?: boolean;
  businessName: string;
  timezone: string;
  today: string;
  tzLabel: string;
  holidays: HolidayOption[];
  tradingHours: TradingDay[];
};

const newId = () => crypto.randomUUID();
const ALL_DAY = "";

const longDate = (d: string) => formatDate(d, { year: false });

/** Pinned to the bottom of the dialog. On phones the buttons stack full width, primary on top. */
function Footer({ onCancel, onRemove, primary, onPrimary, isDisabled }: { onCancel: () => void; onRemove?: () => void; primary: string; onPrimary: () => void; isDisabled?: boolean }) {
  return (
    <div className="sticky -bottom-4 z-10 -mx-5 -mb-4 mt-related flex flex-col-reverse gap-2 border-t border-line bg-subtle px-5 py-3 sm:flex-row sm:items-center sm:justify-end sm:gap-item">
      {onRemove && (
        <Button variant="danger-soft" size="lg" onPress={onRemove} className="max-sm:w-full sm:mr-auto">
          Remove
        </Button>
      )}
      <Button variant="ghost" size="lg" onPress={onCancel} className="max-sm:w-full">
        Cancel
      </Button>
      <Button variant="primary" size="lg" onPress={onPrimary} isDisabled={isDisabled} className="max-sm:w-full">
        {primary}
      </Button>
    </div>
  );
}

/** Two "boxes" like a booking form, so the chosen first and last day are always visible. */
function DayBoxes({ first, last, firstLabel, lastLabel, anchor = null }: { first: string | null; last: string | null; firstLabel: string; lastLabel: string; anchor?: string | null }) {
  // While choosing, the tapped day is the first day and the last box asks for the next tap.
  const shownFirst = anchor ?? first;
  const shownLast = anchor ? null : last;
  const box = (label: string, value: string | null, waiting: boolean) => (
    <div
      className={cx("min-w-0 flex-1 rounded-md px-3 py-2.5 ring-1 ring-inset sm:px-4 sm:py-3", waiting ? "bg-accent-soft ring-accent" : value ? "bg-surface ring-line" : "bg-subtle ring-line-subtle")}
    >
      <p className="text-sm text-fg-muted">{label}</p>
      {value ? (
        <p className="text-base font-medium text-fg">
          <span className="sm:hidden">{formatShortDate(value)}</span>
          <span className="max-sm:hidden">{longDate(value)}</span>
        </p>
      ) : (
        <p className={cx("text-base font-medium", waiting ? "text-accent-text" : "text-fg-muted")}>{waiting ? "Now tap the last day" : "Choose on the calendar"}</p>
      )}
    </div>
  );
  return (
    <div className="flex gap-item" aria-live="polite">
      {box(firstLabel, shownFirst, false)}
      {box(lastLabel, shownLast, Boolean(anchor))}
    </div>
  );
}

/**
 * The first thing in the shutdown dialog: two big boxes, "Closing" and "Reopening". Each shows its
 * date and has its own time choice right inside it, so there is nothing to hunt for. The box that
 * needs the next tap on the calendar is highlighted and says what to do.
 */
function ShutdownBoxes({
  first,
  last,
  anchor,
  closeAt,
  resumeAt,
  onFirst,
  onLast,
  lastError,
  onCloseAt,
  onResumeAt,
  tzLabel,
  today,
  marks,
}: {
  first: string | null;
  last: string | null;
  anchor: string | null;
  closeAt: string;
  resumeAt: string;
  onFirst: (iso: string) => void;
  onLast: (iso: string) => void;
  lastError: string | null;
  onCloseAt: (v: string) => void;
  onResumeAt: (v: string) => void;
  tzLabel: string;
  today: string;
  marks: Record<string, string>;
}) {
  const shownFirst = anchor ?? first;
  const shownLast = anchor ? null : last;
  // 1 = waiting for the first day, 2 = waiting for the last day, 0 = both chosen.
  const waiting = anchor ? 2 : first ? 0 : 1;
  const box = (n: 1 | 2, title: string, hint: string, picker: ReactNode, time: ReactNode) => (
    <div
      className={cx(
        "flex min-w-0 flex-1 flex-col gap-item rounded-lg p-3 ring-1 ring-inset transition-colors duration-150 motion-reduce:transition-none sm:p-4",
        waiting === n ? "bg-accent-soft ring-2 ring-accent" : "bg-surface ring-line",
      )}
    >
      <div>
        <p className="text-sm font-medium text-fg-secondary">
          {n}. {title}
        </p>
        {waiting === n && <p className="text-sm font-medium text-accent-text">{hint}</p>}
      </div>
      {picker}
      {time}
    </div>
  );
  return (
    <div className="flex flex-col gap-item sm:flex-row" aria-live="polite">
      {box(
        1,
        "Closing",
        "Pick a date here or tap a day below",
        <DatePicker aria-label="First closed day" value={shownFirst ?? ""} onChange={onFirst} min={today} marks={marks} />,
        <Select
          label="Phones close"
          size="sm"
          isDisabled={!shownFirst}
          options={[{ value: ALL_DAY, label: "At the start of the day" }, ...timeOptions(closeAt || undefined).map((o) => ({ value: o.value, label: `From ${o.label}` }))]}
          value={closeAt}
          onChange={onCloseAt}
          description={`Times are ${tzLabel}.`}
        />,
      )}
      {box(
        2,
        "Reopening",
        anchor ? "Now tap your last closed day" : "Pick a date here or tap a day below",
        <DatePicker aria-label="Last closed day" value={shownLast ?? ""} onChange={onLast} min={first ?? today} marks={marks} errorMessage={lastError ?? undefined} />,
        <Select
          label="Phones go back to normal"
          size="sm"
          isDisabled={!shownLast}
          options={[{ value: ALL_DAY, label: "Start of business day" }, ...timeOptions(resumeAt || undefined).map((o) => ({ value: o.value, label: `At ${o.label}` }))]}
          value={resumeAt}
          onChange={onResumeAt}
          description="The day after your last closed day."
        />,
      )}
    </div>
  );
}

/**
 * Dates can't overlap something already added. The only ways forward are to change that record
 * instead, or to remove it and add the new dates in its place. Nothing is changed until a button is pressed.
 */
function ClashPanel({ clashes, timezone, onEdit, onReplace }: { clashes: Period[]; timezone: string; onEdit: (p: Period) => void; onReplace: () => void }) {
  const one = clashes.length === 1;
  return (
    <div role="alert" className="flex flex-col gap-item rounded-md bg-warning-soft p-3 ring-1 ring-inset ring-warning-border sm:p-4">
      <div>
        <p className="text-base font-medium text-warning-text">These dates overlap {one ? "something you've already added" : "things you've already added"}</p>
        <ul className="mt-related flex flex-col gap-related">
          {clashes.map((c) => (
            <li key={c.id} className="text-sm text-fg">
              <span className="font-medium">{periodName(c)}</span>: {describePeriod(c, timezone)}
            </li>
          ))}
        </ul>
        <p className="mt-related text-sm text-fg-secondary">You can change {one ? "that one" : "them"} instead, or remove {one ? "it" : "them"} and add these dates.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {one && (
          <Button variant="secondary" size="lg" onPress={() => onEdit(clashes[0])} className="max-sm:w-full">
            Change the existing one
          </Button>
        )}
        <Button variant="danger-soft" size="lg" onPress={onReplace} className="max-sm:w-full">
          {one ? "Remove it and add these dates" : "Remove them and add these dates"}
        </Button>
      </div>
    </div>
  );
}

const holidayMarks = (holidays: HolidayOption[]) => Object.fromEntries(holidays.map((h) => [h.holidayDate, h.regionalNote ? `${h.name} (${h.regionalNote})` : h.name]));

// ── Shutdown ─────────────────────────────────────────────────────────────────

export function ShutdownModal({
  isOpen,
  onClose,
  initial,
  suggested,
  others,
  ctx,
  onSave,
  onRemove,
  onEditExisting,
  onReplace,
}: {
  isOpen: boolean;
  onClose: () => void;
  initial: Period | null;
  suggested: ShutdownDays | null;
  others: Period[];
  ctx: ModalCtx;
  onSave: (p: Period, alsoClosed: Period[]) => void;
  onRemove?: () => void;
  onEditExisting: (p: Period) => void;
  onReplace: (p: Period, alsoClosed: Period[], removeIds: string[]) => void;
}) {
  return (
    <Modal isOpen={isOpen} onOpenChange={(o) => !o && onClose()} size="lg" title={ctx.guided ? "When will you be away?" : initial ? "Change your shutdown" : "Add a shutdown"} description={ctx.guided ? "Step 1 of 3 · Choose your first and last closed days." : "Tap your first closed day, then your last."}>
      {isOpen && <ShutdownBody key={initial?.id ?? "new"} initial={initial} suggested={suggested} others={others} ctx={ctx} onSave={onSave} onRemove={onRemove} onClose={onClose} onEditExisting={onEditExisting} onReplace={onReplace} />}
    </Modal>
  );
}

function ShutdownBody({
  initial,
  suggested,
  others,
  ctx,
  onSave,
  onRemove,
  onClose,
  onEditExisting,
  onReplace,
}: {
  initial: Period | null;
  suggested: ShutdownDays | null;
  others: Period[];
  ctx: ModalCtx;
  onSave: (p: Period, alsoClosed: Period[]) => void;
  onRemove?: () => void;
  onClose: () => void;
  onEditExisting: (p: Period) => void;
  onReplace: (p: Period, alsoClosed: Period[], removeIds: string[]) => void;
}) {
  const start = initial ? daysFromShutdown(initial) : suggested;
  const [range, setRange] = useState<IsoRange | null>(start ? { start: start.first, end: start.last } : null);
  const [closeAt, setCloseAt] = useState(start?.closeAt ?? ALL_DAY);
  const [resumeAt, setResumeAt] = useState(start?.resumeAt ?? ALL_DAY);
  const [tried, setTried] = useState(false);
  const [anchor, setAnchor] = useState<string | null>(null);
  const onAnchor = useCallback((a: string | null) => setAnchor(a), []);
  const [keepDropped, setKeepDropped] = useState(true);
  const marks = useMemo(() => holidayMarks(ctx.holidays), [ctx.holidays]);

  const [lastError, setLastError] = useState<string | null>(null);
  // Typing or choosing a date in a box keeps the other box sensible: a new first day after the last day moves the last day with it.
  function pickFirst(iso: string) {
    if (!iso) return;
    setLastError(null);
    setRange((r) => ({ start: iso, end: r && r.end >= iso ? r.end : iso }));
  }
  function pickLast(iso: string) {
    if (!iso) return;
    if (range && iso < range.start) return setLastError("Choose a day on or after your first closed day.");
    setLastError(null);
    setRange({ start: range?.start ?? iso, end: iso });
  }

  const days: ShutdownDays | null = range
    ? {
        first: range.start,
        last: range.end,
        closeAt: closeAt || null,
        resumeAt: resumeAt || null,
      }
    : null;
  const error = shutdownDaysError(days, ctx);
  const period =
    days && !error
      ? shutdownFromDays(days, {
          id: initial?.id ?? newId(),
          label: initial?.label ?? "",
          holidayId: null,
        })
      : null;

  const covered = period ? ctx.holidays.filter((h) => holidayState(h, [period], ctx.timezone).status === "covered") : [];
  // A public holiday these dates already include is simply absorbed; anything else that overlaps blocks the save.
  const clashes = period
    ? overlappingWith(
        period,
        others.filter((o) => !(o.holidayId && covered.some((h) => h.id === o.holidayId))),
        ctx.timezone,
      )
    : [];
  const back =
    period && days
      ? days.resumeAt
        ? null
        : nextNormalDay(
            addDays(days.last, 1),
            others.filter((o) => o.kind === "closed"),
            ctx.timezone,
          )
      : null;
  const count = days ? daysBetween(days.first, days.last) + 1 : 0;
  // Holidays the old dates covered that the new ones don't: never let them fall off unannounced.
  const dropped =
    initial && period
      ? ctx.holidays.filter(
          (h) =>
            h.holidayDate >= ctx.today &&
            holidayState(h, [initial], ctx.timezone).status === "covered" &&
            holidayState(h, [period], ctx.timezone).status !== "covered" &&
            !others.some((o) => o.holidayId === h.id),
        )
      : [];

  const alsoClosed = () => (keepDropped ? dropped.map((h) => holidayPeriod(h, newId)) : []);
  function save() {
    setTried(true);
    if (period && clashes.length === 0) onSave(period, alsoClosed());
  }

  return (
    <div className="flex flex-col gap-group">
      <ShutdownBoxes
        first={range?.start ?? null}
        last={range?.end ?? null}
        anchor={anchor}
        closeAt={closeAt}
        resumeAt={resumeAt}
        onFirst={pickFirst}
        onLast={pickLast}
        lastError={lastError}
        onCloseAt={setCloseAt}
        onResumeAt={setResumeAt}
        tzLabel={ctx.tzLabel}
        today={ctx.today}
        marks={marks}
      />

      <div className="flex min-h-12 flex-col gap-related" aria-live="polite">
        {anchor ? null : period && days ? (
          <>
            <p className="text-base font-medium text-fg">
              {count === 1 ? `Closed on ${longDate(days.first)}` : `Closed from ${longDate(days.first)} through ${longDate(days.last)}, inclusive`}
              {days.closeAt ? ` (from ${formatTime(days.closeAt)})` : ""}
              {days.resumeAt ? ` (until ${formatTime(days.resumeAt)})` : ""}.
            </p>
            <p className="text-sm text-fg-secondary">
              {days.resumeAt
                ? `Phones go back to normal at ${formatTime(days.resumeAt)} on ${longDate(days.last)}.`
                : back
                  ? `Phones go back to normal from ${longDate(back)}${back !== addDays(days.last, 1) ? ", after your other closure" : ""}.`
                  : null}
            </p>
            {covered.length > 0 && <p className="text-sm text-fg-secondary">Includes {listNames(covered.map((h) => h.name))}.</p>}
            {dropped.length > 0 && (
              <Checkbox isSelected={keepDropped} onChange={setKeepDropped} className="mt-related items-start rounded-md bg-warning-soft p-3 [&>span:first-child]:mt-0.5">
                <span className="text-sm text-fg">
                  These dates no longer include {listNames(dropped.map((h) => h.name))}. <span className="font-medium">Keep {dropped.length === 1 ? "it" : "them"} closed</span>
                </span>
              </Checkbox>
            )}
          </>
        ) : (
          (tried || (range && error)) && error && <p className="text-sm font-medium text-error-text">{error}</p>
        )}
      </div>

      {period && clashes.length > 0 && <ClashPanel clashes={clashes} timezone={ctx.timezone} onEdit={onEditExisting} onReplace={() => onReplace(period, alsoClosed(), clashes.map((c) => c.id))} />}

      <RangePicker
        aria-label="Closed days"
        value={range}
        onChange={(r) => {
          setLastError(null);
          setRange(r);
        }}
        onAnchorChange={onAnchor}
        minValue={ctx.today}
        marks={marks}
        defaultMonth={range?.start ?? suggested?.first ?? ctx.today}
        className="self-center"
      />

      <Footer onCancel={onClose} onRemove={onRemove} primary={ctx.guided ? "Continue" : initial ? "Save changes" : "Add shutdown"} onPrimary={save} isDisabled={clashes.length > 0} />
    </div>
  );
}

// ── Public holidays ─────────────────────────────────────────────────────────

export function HolidaysModal({
  isOpen,
  onClose,
  periods,
  kept,
  ctx,
  onSave,
}: {
  isOpen: boolean;
  onClose: () => void;
  periods: Period[];
  kept: Period[];
  ctx: ModalCtx;
  onSave: (periods: Period[]) => void;
}) {
  return (
    <Modal isOpen={isOpen} onOpenChange={(o) => !o && onClose()} size="lg" title="Which public holidays will you be closed for?" description={`${ctx.guided ? "Step 1 of 3 · " : ""}Holidays for ${ctx.businessName}’s location.`}>
      {isOpen && <HolidaysBody periods={periods} kept={kept} ctx={ctx} onSave={onSave} onClose={onClose} />}
    </Modal>
  );
}

function HolidaysBody({ periods, kept, ctx, onSave, onClose }: { periods: Period[]; kept: Period[]; ctx: ModalCtx; onSave: (periods: Period[]) => void; onClose: () => void }) {
  const upcoming = ctx.holidays.filter((h) => h.holidayDate >= ctx.today);
  // Local copy: ticking boxes changes nothing until "Save holidays".
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(periods.filter((p) => p.holidayId).map((p) => p.holidayId as string)));
  const states = upcoming.map((h) => ({
    h,
    s: holidayState(h, periods, ctx.timezone, undefined, kept),
  }));
  const isOn = (h: HolidayOption, s: ReturnType<typeof holidayState>) => s.status === "covered" || chosen.has(h.id);
  const selectable = states.filter((x) => x.s.status !== "covered");
  const count = states.filter((x) => isOn(x.h, x.s)).length;

  function save() {
    const kept = periods.filter((p) => !p.holidayId || chosen.has(p.holidayId));
    const added = upcoming
      .filter((h) => chosen.has(h.id) && !periods.some((p) => p.holidayId === h.id) && holidayState(h, periods, ctx.timezone).status !== "covered")
      .map((h) => holidayPeriod(h, newId));
    onSave([...kept, ...added]);
  }

  return (
    <div className="flex flex-col gap-item">
      {upcoming.length === 0 ? (
        <p className="text-base text-fg-secondary">There are no upcoming public holidays for your location in this period.</p>
      ) : selectable.length === 0 ? (
        <p className="text-base text-fg-secondary">All public holidays in this period are already included in your shutdown.</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-item">
            <p className="text-sm text-fg-muted" aria-live="polite">
              {count} of {states.length} selected
            </p>
            {selectable.some((x) => !chosen.has(x.h.id)) && (
              <LinkButton size="sm" onPress={() => setChosen(new Set([...chosen, ...selectable.map((x) => x.h.id)]))}>
                Select all
              </LinkButton>
            )}
          </div>
          <ul className="-mx-2 flex flex-col">
            {states.map(({ h, s }) => (
              <li key={h.id}>
                <Checkbox
                  isSelected={isOn(h, s)}
                  isDisabled={s.status === "covered"}
                  onChange={(on) =>
                    setChosen((c) => {
                      const n = new Set(c);
                      if (on) n.add(h.id);
                      else n.delete(h.id);
                      return n;
                    })
                  }
                  className="min-h-14 items-start rounded-md px-2 py-3 data-hovered:bg-subtle [&>span:first-child]:mt-0.5"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-base font-medium text-fg">{h.name}</span>
                    <span className="text-sm text-fg-secondary">
                      {longDate(h.holidayDate)}
                      {h.partDayStart ? ` · from ${formatTime(h.partDayStart.slice(0, 5))} (part-day holiday)` : ""}
                      {h.regionalNote ? ` · ${h.regionalNote}` : ""}
                    </span>
                    {h.tranTechClosed && <span className="text-sm text-fg-secondary">Our office is closed on this day too</span>}
                    {s.status === "covered" && <span className="text-sm font-medium text-success-text">Included in your shutdown</span>}
                  </span>
                </Checkbox>
              </li>
            ))}
          </ul>
        </>
      )}
      {selectable.length === 0 ? <Footer onCancel={onClose} primary="Done" onPrimary={onClose} /> : <Footer onCancel={onClose} primary={ctx.guided && count ? "Continue" : "Save holidays"} onPrimary={save} />}
    </div>
  );
}

// ── One public holiday ───────────────────────────────────────────────────────

export function HolidayEditModal({
  isOpen,
  onClose,
  period,
  ctx,
  onSave,
  onRemove,
}: {
  isOpen: boolean;
  onClose: () => void;
  period: Period | null;
  ctx: ModalCtx;
  onSave: (p: Period) => void;
  onRemove: () => void;
}) {
  const h = period ? ctx.holidays.find((x) => x.id === period.holidayId) : undefined;
  const name = h?.name ?? period?.label ?? "Public holiday";
  return (
    <Modal isOpen={isOpen} onOpenChange={(o) => !o && onClose()} size="lg" title={name} description={period ? `${ctx.guided ? "Step 1 of 3 · " : ""}${longDate(period.startDate)}` : undefined}>
      {isOpen && period && <HolidayEditBody key={period.id} period={period} holiday={h} ctx={ctx} onSave={onSave} onRemove={onRemove} onClose={onClose} />}
    </Modal>
  );
}

function HolidayEditBody({
  period,
  holiday,
  ctx,
  onSave,
  onRemove,
  onClose,
}: {
  period: Period;
  holiday?: HolidayOption;
  ctx: ModalCtx;
  onSave: (p: Period) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const official = holiday?.partDayStart?.slice(0, 5) ?? null;
  const [mode, setMode] = useState(period.startTime && period.startTime !== "00:00" ? "from" : "all");
  const [time, setTime] = useState(period.startTime && period.startTime !== "00:00" ? period.startTime : (official ?? "12:00"));
  const save = () =>
    onSave({
      ...period,
      startTime: mode === "all" ? "00:00" : time,
      endDate: addDays(period.startDate, 1),
      endTime: "00:00",
    });
  return (
    <div className="flex flex-col gap-group">
      <ChoiceCardGroup aria-label="How you'll be closed" value={mode} onChange={setMode}>
        <ChoiceCard value="all" title="Closed all day" />
        <ChoiceCard
          value="from"
          title="Closed from a set time"
          description={official ? `The public holiday starts at ${formatTime(official)}.` : "Open in the morning, then closed for the rest of the day."}
        />
      </ChoiceCardGroup>
      {mode === "from" && <Select label="Close from" className="max-w-xs" options={timeOptions(time)} value={time} onChange={setTime} description={`All times are ${ctx.tzLabel}.`} />}
      <Footer onCancel={onClose} onRemove={onRemove} primary={ctx.guided ? "Continue" : "Save changes"} onPrimary={save} />
    </div>
  );
}

// ── Different opening hours ─────────────────────────────────────────────────

type HoursMode = "early" | "late" | "both";

export function HoursModal({
  isOpen,
  onClose,
  initial,
  defaultDay,
  selectedRange,
  others,
  ctx,
  onSave,
  onRemove,
  onEditExisting,
  onReplace,
}: {
  isOpen: boolean;
  onClose: () => void;
  initial: Period | null;
  defaultDay: string;
  selectedRange?: IsoRange;
  others: Period[];
  ctx: ModalCtx;
  onSave: (p: Period) => void;
  onRemove?: () => void;
  onEditExisting: (p: Period) => void;
  onReplace: (p: Period, removeIds: string[]) => void;
}) {
  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={initial ? "Change your opening hours" : "Change opening hours"}
      description={ctx.guided ? "Step 1 of 3 · Choose the days your hours will be different." : "Choose the days your hours will be different."}
    >
      {isOpen && <HoursBody key={initial?.id ?? "new"} initial={initial} defaultDay={defaultDay} selectedRange={selectedRange} others={others} ctx={ctx} onSave={onSave} onRemove={onRemove} onClose={onClose} onEditExisting={onEditExisting} onReplace={onReplace} />}
    </Modal>
  );
}

function HoursBody({
  initial,
  defaultDay,
  selectedRange,
  others,
  ctx,
  onSave,
  onRemove,
  onClose,
  onEditExisting,
  onReplace,
}: {
  initial: Period | null;
  defaultDay: string;
  selectedRange?: IsoRange;
  others: Period[];
  ctx: ModalCtx;
  onSave: (p: Period) => void;
  onRemove?: () => void;
  onClose: () => void;
  onEditExisting: (p: Period) => void;
  onReplace: (p: Period, removeIds: string[]) => void;
}) {
  const [range, setRange] = useState<IsoRange | null>(initial ? { start: initial.startDate, end: initial.endDate } : selectedRange ?? null);
  const usual = usualHours(range?.start ?? defaultDay, ctx.tradingHours) ?? {
    opens: "08:30",
    closes: "17:00",
  };
  const startMode: HoursMode = initial ? (initial.dailyOpen === usual.opens ? "early" : initial.dailyClose === usual.closes ? "late" : "both") : "early";
  const [mode, setMode] = useState<HoursMode>(startMode);
  const [opens, setOpens] = useState(initial?.dailyOpen || usual.opens);
  const [closes, setCloses] = useState(initial?.dailyClose || "12:00");
  const [tried, setTried] = useState(false);
  const marks = useMemo(() => holidayMarks(ctx.holidays), [ctx.holidays]);

  const open = mode === "early" ? usual.opens : opens;
  const close = mode === "late" ? usual.closes : closes;
  const error = !range
    ? "Choose the days on the calendar."
    : range.end < ctx.today
      ? "These dates have already passed."
      : close <= open
        ? "Closing time must be after opening time."
        : daysBetween(range.start, range.end) > 61
          ? "That's more than 62 days. Add a second change for the rest."
          : null;
  const period: Period | null =
    range && !error
      ? {
          id: initial?.id ?? newId(),
          kind: "reduced_hours",
          label: initial?.label ?? "",
          holidayId: null,
          startDate: range.start,
          startTime: "",
          endDate: range.end,
          endTime: "",
          dailyOpen: open,
          dailyClose: close,
        }
      : null;
  const valid = period ? periodRange(period, ctx.timezone) !== null : false;
  const clashes = period && valid ? overlappingWith(period, others, ctx.timezone) : [];
  const [anchor, setAnchor] = useState<string | null>(null);
  const onAnchor = useCallback((a: string | null) => setAnchor(a), []);

  function setModeKeepingTimes(m: HoursMode) {
    setMode(m);
    if (m === "late" && opens === usual.opens) setOpens("10:00");
    if (m === "early" && closes === usual.closes) setCloses("12:00");
  }

  return (
    <div className="flex flex-col gap-group">
      <DayBoxes first={range?.start ?? null} last={range?.end ?? null} firstLabel="First day" lastLabel="Last day" anchor={anchor} />
      <div className="flex min-h-10 flex-col gap-related" aria-live="polite">
        {anchor ? null : period && valid ? (
          <>
            <p className="text-base font-medium text-fg">
              {range!.start === range!.end ? longDate(range!.start) : `${longDate(range!.start)} through ${longDate(range!.end)}`}: open {formatTime(open)} to {formatTime(close)}. Callers outside
              those hours hear your holiday greeting.
            </p>
          </>
        ) : (
          (tried || (range && error)) && error && <p className="text-sm font-medium text-error-text">{error}</p>
        )}
      </div>
      {period && valid && clashes.length > 0 && <ClashPanel clashes={clashes} timezone={ctx.timezone} onEdit={onEditExisting} onReplace={() => onReplace(period, clashes.map((c) => c.id))} />}
      <RangePicker
        aria-label="Days with different hours"
        value={range}
        onChange={setRange}
        onAnchorChange={onAnchor}
        minValue={ctx.today}
        marks={marks}
        defaultMonth={range?.start ?? defaultDay}
        className="self-center"
      />

      <div className="flex flex-col gap-item">
        <SegmentedControl
          aria-label="What changes"
          value={mode}
          onChange={(v) => setModeKeepingTimes(v as HoursMode)}
          options={[
            { id: "early", label: "Close early" },
            { id: "late", label: "Open late" },
            { id: "both", label: "Set both" },
          ]}
        />
        <p className="text-sm text-fg-muted">
          Your usual hours are {formatTime(usual.opens)} to {formatTime(usual.closes)}.
        </p>
        <div className="grid gap-item sm:grid-cols-2">
          {mode !== "early" && <Select label="Open from" options={timeOptions(opens)} value={opens} onChange={setOpens} />}
          {mode !== "late" && <Select label="Close at" options={timeOptions(closes)} value={closes} onChange={setCloses} />}
        </div>
      </div>

      <Footer
        onCancel={onClose}
        onRemove={onRemove}
        primary={ctx.guided ? "Continue" : initial ? "Save changes" : "Save hours"}
        isDisabled={clashes.length > 0}
        onPrimary={() => {
          setTried(true);
          if (period && valid && clashes.length === 0) onSave(period);
        }}
      />
    </div>
  );
}

function listNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
