"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { describeArrangement, arrangementTitle, holidayState } from "@/lib/portal/arrangements";
import type { ArrangementStatus } from "@/lib/portal/request-types";
import type { Period } from "@/lib/portal/schema";
import { CALL_OPTION_LABELS, draftNeedsGreeting } from "@/lib/portal/schema";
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
          <dt className="text-base font-medium text-fg-secondary">{i.label}</dt>
          <dd className="mt-0.5 text-base text-fg">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DetailsPanel({ data, selection, onAddShutdown, onAddHours, onConfigureHoliday, onEdit, onViewRequest, onReviewAndSend, onEditCalls, onEditGreeting, onClearSelection }: DetailsPanelProps) {
  const reduce = useReducedMotion();
  const { draft, holidays, statuses, request, timezone } = data;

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

  const greetingApplies = draft.operation !== "normal" && draftNeedsGreeting(draft);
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

  function arrangementBlock(p: Period) {
    const d = describeArrangement(p);
    const s = statusFor(p);
    return (
      <div key={p.id} className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-medium text-fg">{arrangementTitle(p, holidays)}</p>
            <p className="text-base text-fg-secondary">{d.when}</p>
            {d.detail && <p className="text-base text-fg-secondary">{d.detail}</p>}
          </div>
          <StatusBadge tone={s.tone}>{s.badge}</StatusBadge>
        </div>
        <p className="text-base text-fg-secondary">{s.note}</p>
        <div>
          <Button size="sm" variant="secondary" onPress={() => onEdit(p.id)}>
            Edit
          </Button>
        </div>
      </div>
    );
  }

  let body: ReactNode;
  let heading = "Details";
  if (view.kind === "none") return null;
  if (view.kind === "date" || view.kind === "range") {
    const start = view.kind === "date" ? view.date : view.start;
    const end = view.kind === "date" ? view.date : view.end;
    const days = daysBetween(start, end) + 1;
    heading = start === end ? formatDate(start) : `${formatShortDate(start)} – ${formatShortDate(end)}`;
    const covering = draft.periods.find((p) => p.startDate && p.startDate <= end && p.endDate >= start && !(p.kind === "closed" && p.endDate === start && p.endTime === "00:00"));
    body = (
      <div className="flex flex-col gap-4">
        {days > 1 && <p className="text-base text-fg-secondary">{days} days</p>}
        {covering ? (
          <>
            <p className="text-base text-fg-secondary">This overlaps an arrangement you already have.</p>
            {arrangementBlock(covering)}
          </>
        ) : (
          <p className="text-base text-fg-secondary">Normal phone arrangements apply.</p>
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
          <StatusBadge tone={statusFor(state.period).tone}>{statusFor(state.period).badge}</StatusBadge>
          <p className="text-base text-fg-secondary">{statusFor(state.period).note}</p>
          <Button size="sm" variant="secondary" onPress={() => onEdit(state.period.id)}>
            Edit
          </Button>
        </div>
      );
    } else if (state.status === "covered") {
      status = (
        <div className="flex flex-col items-start gap-2">
          <p className="text-base text-fg">
            Included in <span className="font-medium">{arrangementTitle(state.by, holidays)}</span> ({describeArrangement(state.by).when}).
          </p>
          <Button size="sm" variant="secondary" onPress={() => onEdit(state.by.id)}>
            Edit
          </Button>
        </div>
      );
    } else {
      status = <p className="text-base text-fg-secondary">No arrangement yet. Phones work as normal unless you configure this holiday.</p>;
    }
    body = (
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-base text-fg">{formatDate(holiday.holidayDate)}</p>
          {holiday.regionalNote && <p className="text-base text-fg-secondary">{holiday.regionalNote}</p>}
          {holiday.tranTechClosed && <p className="mt-related text-base font-medium text-fg">Our office is closed on this day too.</p>}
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
    const option = period.calls?.option ?? draft.callOption;
    const instruction = option === "forward" ? period.calls?.forwardNumber ?? draft.forwardNumber : option === "custom" ? period.calls?.instructions ?? draft.callInstructions : "";
    body = (
      <div className="flex flex-col gap-4">
        <Facts
          items={[
            { label: "Dates", value: d.when },
            ...(period.kind === "reduced_hours" && d.detail ? [{ label: "Opening hours", value: d.detail }] : d.detail ? [{ label: "What happens", value: d.detail }] : []),
            { label: "Incoming calls", value: [option ? CALL_OPTION_LABELS[option] : "Not chosen yet", instruction].filter(Boolean).join(" · ") },
            { label: "Status", value: <span className="inline-flex flex-wrap items-center gap-2"><StatusBadge tone={s.tone}>{s.badge}</StatusBadge><span className="text-fg-secondary">{s.note}</span></span> },
          ]}
        />
        <div className="flex flex-col items-start gap-2">
          <Button variant={request.hasUnsentChanges ? "secondary" : "primary"} onPress={() => onEdit(period.id)}>
            Edit
          </Button>
          {callsButtons}
          {reviewButton}
          {request.submittedAt && <Button variant="ghost" onPress={onViewRequest}>View request</Button>}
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
        <Button size="lg" variant="ghost" iconOnly aria-label="Clear selection" onPress={onClearSelection}>
            <X />
        </Button>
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
