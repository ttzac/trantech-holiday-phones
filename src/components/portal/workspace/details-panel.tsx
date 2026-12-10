"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Divider } from "@/components/ui/divider";
import { StatusBadge } from "@/components/ui/status-badge";
import { describeArrangement, arrangementTitle, holidayState } from "@/lib/portal/arrangements";
import type { ArrangementStatus } from "@/lib/portal/request-types";
import type { Period } from "@/lib/portal/schema";
import { CALL_OPTION_LABELS, needsGreeting } from "@/lib/portal/schema";
import { IMPLEMENTATION_STATUS, type Tone } from "@/lib/labels";
import { daysBetween, formatDate, formatShortDate } from "@/lib/time";
import type { CalendarSelection, WorkspaceData } from "./contracts";

export interface DetailsPanelProps {
  data: WorkspaceData;
  selection: CalendarSelection;
  onAddShutdown: (range?: { start: string; end: string }) => void;
  onAddHours: (range?: { start: string; end: string }) => void;
  onConfigureHoliday: (holidayId: string) => void;
  onEdit: (periodId: string) => void;
  onViewRequest: () => void;
  onReviewAndSend: () => void;
  onEditCalls: () => void;
  onEditGreeting: () => void;
  onClearSelection: () => void;
}

function selectionKey(s: CalendarSelection): string {
  switch (s.kind) {
    case "none":
      return "none";
    case "date":
      return `date:${s.date}`;
    case "range":
      return `range:${s.start}:${s.end}`;
    case "holiday":
      return `holiday:${s.holidayId}`;
    case "arrangement":
      return `arrangement:${s.periodId}`;
  }
}

/** Status of one arrangement in plain English, from real request state. */
function statusOf(status: ArrangementStatus, implementation: string): { tone: Tone; badge: string; note: string } {
  const real = IMPLEMENTATION_STATUS[implementation]?.clientLabel ?? "Received";
  if (status === "confirmed") return { tone: "success", badge: "Confirmed", note: real };
  if (status === "requested") return { tone: "info", badge: "Requested", note: real };
  return { tone: "neutral", badge: "Draft", note: "Not sent to TranTech yet" };
}

function Title({ children }: { children: ReactNode }) {
  return <h2 className="text-base font-medium text-fg">{children}</h2>;
}

function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="flex flex-col gap-3">
      {items.map((i) => (
        <div key={i.label}>
          <dt className="text-sm font-medium text-fg-secondary">{i.label}</dt>
          <dd className="mt-0.5 text-sm text-fg">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DetailsPanel({ data, selection, onAddShutdown, onAddHours, onConfigureHoliday, onEdit, onViewRequest, onReviewAndSend, onEditCalls, onEditGreeting, onClearSelection }: DetailsPanelProps) {
  const reduce = useReducedMotion();
  const { draft, holidays, statuses, request, timezone, today } = data;

  const callText = draft.callOption ? CALL_OPTION_LABELS[draft.callOption] : "Not chosen yet";
  const statusFor = (p: Period) => statusOf(statuses[p.id] ?? "draft", request.implementationStatus);
  const reviewButton = request.hasUnsentChanges ? (
    <Button variant="primary" onPress={onReviewAndSend}>
      Review and send
    </Button>
  ) : null;

  // Resolve the selection against real data; anything that no longer exists falls back to the overview.
  const period = selection.kind === "arrangement" ? draft.periods.find((p) => p.id === selection.periodId) : undefined;
  const holiday = selection.kind === "holiday" ? holidays.find((h) => h.id === selection.holidayId) : undefined;
  const view: CalendarSelection =
    (selection.kind === "arrangement" && !period) || (selection.kind === "holiday" && !holiday) ? { kind: "none" } : selection;

  const greetingApplies = draft.operation !== "normal" && needsGreeting(draft.callOption ?? undefined);
  const callsButtons = (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" onPress={onEditCalls}>
        Edit incoming calls
      </Button>
      {greetingApplies && (
        <Button size="sm" variant="secondary" onPress={onEditGreeting}>
          Edit greeting
        </Button>
      )}
    </div>
  );

  function arrangementBlock(p: Period, compact = false) {
    const d = describeArrangement(p);
    const s = statusFor(p);
    return (
      <div key={p.id} className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-fg">{arrangementTitle(p, holidays)}</p>
            <p className="text-sm text-fg-secondary">{d.when}</p>
            {d.detail && <p className="text-sm text-fg-secondary">{d.detail}</p>}
          </div>
          <StatusBadge tone={s.tone}>{s.badge}</StatusBadge>
        </div>
        {!compact && <p className="text-sm text-fg-secondary">{s.note}</p>}
        {compact && <p className="text-sm text-fg-secondary">{s.note}</p>}
        <div>
          <Button size="sm" variant={compact ? "secondary" : "primary"} onPress={() => onEdit(p.id)}>
            Edit
          </Button>
        </div>
      </div>
    );
  }

  let body: ReactNode;
  let heading = "Your next arrangements";

  if (view.kind === "none") {
    const upcoming = draft.periods
      .filter((p) => p.startDate && p.endDate >= today)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .slice(0, 3);
    body =
      upcoming.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-fg-secondary">Normal phone arrangements apply.</p>
          <Button variant="primary" onPress={() => onAddShutdown()}>
            Add shutdown
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {upcoming.map((p, i) => (
            <div key={p.id} className="flex flex-col gap-4">
              {i > 0 && <Divider />}
              {arrangementBlock(p, true)}
            </div>
          ))}
          <Divider />
          <Facts items={[{ label: "Incoming calls", value: callText }]} />
          {callsButtons}
          <div className="flex flex-col items-start gap-2">
            {reviewButton}
            <Button variant="secondary" onPress={onViewRequest}>
              View request details
            </Button>
          </div>
        </div>
      );
  } else if (view.kind === "date" || view.kind === "range") {
    const start = view.kind === "date" ? view.date : view.start;
    const end = view.kind === "date" ? view.date : view.end;
    const days = daysBetween(start, end) + 1;
    heading = start === end ? formatDate(start) : `${formatShortDate(start)} – ${formatShortDate(end)}`;
    const covering = draft.periods.find((p) => p.startDate && p.startDate <= end && p.endDate >= start && !(p.kind === "closed" && p.endDate === start && p.endTime === "00:00"));
    body = (
      <div className="flex flex-col gap-4">
        {days > 1 && <p className="text-sm text-fg-secondary">{days} days</p>}
        {covering ? (
          <>
            <p className="text-sm text-fg-secondary">This overlaps an arrangement you already have.</p>
            {arrangementBlock(covering, true)}
          </>
        ) : (
          <p className="text-sm text-fg-secondary">Normal phone arrangements apply.</p>
        )}
        <div className="flex flex-col items-start gap-2">
          <Button variant="primary" onPress={() => onAddShutdown({ start, end })}>
            Add shutdown
          </Button>
          <Button variant="secondary" onPress={() => onAddHours({ start, end })}>
            Different opening hours
          </Button>
        </div>
      </div>
    );
  } else if (view.kind === "holiday" && holiday) {
    heading = holiday.name;
    const state = holidayState(holiday, draft.periods, timezone);
    let status: ReactNode;
    if (state.status === "selected") {
      status = (
        <div className="flex flex-col items-start gap-2">
          <StatusBadge tone={statusFor(state.period).tone}>You&apos;re closed</StatusBadge>
          <p className="text-sm text-fg-secondary">{statusFor(state.period).note}</p>
          <Button size="sm" variant="secondary" onPress={() => onEdit(state.period.id)}>
            Edit
          </Button>
        </div>
      );
    } else if (state.status === "covered") {
      status = (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-fg">
            You&apos;re closed: covered by <span className="font-medium">{arrangementTitle(state.by, holidays)}</span> ({describeArrangement(state.by).when}).
          </p>
          <Button size="sm" variant="secondary" onPress={() => onEdit(state.by.id)}>
            Edit
          </Button>
        </div>
      );
    } else {
      status = <p className="text-sm text-fg-secondary">No arrangement yet. Phones work as normal unless you configure this holiday.</p>;
    }
    body = (
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-sm text-fg">{formatDate(holiday.holidayDate)}</p>
          {holiday.regionalNote && <p className="text-sm text-fg-secondary">{holiday.regionalNote}</p>}
          {holiday.tranTechClosed && <p className="mt-related text-sm font-medium text-fg">Our office is closed on this day too.</p>}
        </div>
        {status}
        <div className="flex flex-col items-start gap-2">
          <Button variant={state.status === "open" ? "primary" : "secondary"} onPress={() => onConfigureHoliday(holiday.id)}>
            Configure holiday
          </Button>
          {reviewButton}
        </div>
      </div>
    );
  } else if (view.kind === "arrangement" && period) {
    heading = arrangementTitle(period, holidays);
    const d = describeArrangement(period);
    const s = statusFor(period);
    body = (
      <div className="flex flex-col gap-4">
        <Facts
          items={[
            { label: "Dates", value: d.when },
            ...(period.kind === "reduced_hours" && d.detail ? [{ label: "Opening hours", value: d.detail }] : d.detail ? [{ label: "What happens", value: d.detail }] : []),
            { label: "Incoming calls", value: callText },
            { label: "Status", value: <span className="inline-flex flex-wrap items-center gap-2"><StatusBadge tone={s.tone}>{s.badge}</StatusBadge><span className="text-fg-secondary">{s.note}</span></span> },
          ]}
        />
        <div className="flex flex-col items-start gap-2">
          <Button variant={request.hasUnsentChanges ? "secondary" : "primary"} onPress={() => onEdit(period.id)}>
            Edit
          </Button>
          {callsButtons}
          {reviewButton}
        </div>
      </div>
    );
  }

  const key = selectionKey(view);
  const t = reduce ? { duration: 0 } : { duration: 0.16, ease: "easeOut" as const };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <Title>{heading}</Title>
        {view.kind !== "none" && (
          <Button size="2xs" variant="ghost" iconOnly aria-label="Clear selection" onPress={onClearSelection}>
            <X />
          </Button>
        )}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={key}
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={t}
        >
          {body}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
