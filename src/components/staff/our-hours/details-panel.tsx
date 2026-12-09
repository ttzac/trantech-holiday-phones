"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";
import type { CalendarSelection } from "@/components/portal/workspace/contracts";
import { Button } from "@/components/ui/button";
import { Divider } from "@/components/ui/divider";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Tone } from "@/lib/labels";
import { arrangementTitle, describeArrangement, holidayState } from "@/lib/portal/arrangements";
import type { HolidayOption } from "@/lib/portal/presets";
import type { ArrangementStatus } from "@/lib/portal/request-types";
import { CALL_OPTION_LABELS, type Draft, type Period } from "@/lib/portal/schema";
import { OWN_STATUS_LABEL } from "@/lib/staff/own-hours-logic";
import { daysBetween, formatDate, formatShortDate } from "@/lib/time";

const TONE: Record<ArrangementStatus, Tone> = { draft: "neutral", requested: "info", confirmed: "success" };
const NOTE: Record<ArrangementStatus, string> = {
  draft: "Not saved yet. Press Save arrangements to keep it.",
  requested: "Saved, but not yet recorded as applied in Maxo.",
  confirmed: "A technician recorded this as configured in Maxo.",
};

function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="flex flex-col gap-3">
      {items.map((i) => (
        <div key={i.label}>
          <dt className="text-sm font-medium text-fg-muted">{i.label}</dt>
          <dd className="mt-0.5 text-sm text-fg">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Contextual details for TranTech's own calendar: staff wording, honest Saved / Applied states. */
export function OurDetailsPanel({
  draft,
  holidays,
  statuses,
  selection,
  timezone,
  today,
  canEdit,
  onAddShutdown,
  onAddHours,
  onConfigureHoliday,
  onEdit,
  onEditCalls,
  onClear,
}: {
  draft: Draft;
  holidays: HolidayOption[];
  statuses: Record<string, ArrangementStatus>;
  selection: CalendarSelection;
  timezone: string;
  today: string;
  canEdit: boolean;
  onAddShutdown: (range?: { start: string; end: string }) => void;
  onAddHours: (range?: { start: string; end: string }) => void;
  onConfigureHoliday: (holidayId: string) => void;
  onEdit: (periodId: string) => void;
  onEditCalls: () => void;
  onClear: () => void;
}) {
  const callText = draft.callOption ? CALL_OPTION_LABELS[draft.callOption] : "Not chosen yet";
  const period = selection.kind === "arrangement" ? draft.periods.find((p) => p.id === selection.periodId) : undefined;
  const holiday = selection.kind === "holiday" ? holidays.find((h) => h.id === selection.holidayId) : undefined;
  const view: CalendarSelection = (selection.kind === "arrangement" && !period) || (selection.kind === "holiday" && !holiday) ? { kind: "none" } : selection;
  const st = (p: Period) => statuses[p.id] ?? "draft";

  const editBtn = (id: string, primary = false) =>
    canEdit ? (
      <Button size="sm" variant={primary ? "primary" : "secondary"} onPress={() => onEdit(id)}>
        Edit
      </Button>
    ) : null;

  function block(p: Period) {
    const d = describeArrangement(p);
    return (
      <div key={p.id} className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-fg">{arrangementTitle(p, holidays)}</p>
            <p className="text-sm text-fg-secondary">{d.when}</p>
            {d.detail && <p className="text-sm text-fg-muted">{d.detail}</p>}
          </div>
          <StatusBadge tone={TONE[st(p)]}>{OWN_STATUS_LABEL[st(p)]}</StatusBadge>
        </div>
        <p className="text-sm text-fg-muted">{NOTE[st(p)]}</p>
        <div>{editBtn(p.id)}</div>
      </div>
    );
  }

  let heading = "Next arrangements";
  let body: ReactNode = null;
  if (view.kind === "none") {
    const upcoming = draft.periods.filter((p) => p.startDate && p.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 4);
    body =
      upcoming.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-fg-secondary">No holiday arrangements. Our phones follow our normal hours.</p>
          {canEdit && (
            <Button variant="primary" onPress={() => onAddShutdown()}>
              Add shutdown
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {upcoming.map((p, i) => (
            <div key={p.id} className="flex flex-col gap-4">
              {i > 0 && <Divider />}
              {block(p)}
            </div>
          ))}
          <Divider />
          <Facts items={[{ label: "Incoming calls", value: callText }]} />
          {canEdit && (
            <div>
              <Button size="sm" variant="secondary" onPress={onEditCalls}>
                Incoming calls and greeting
              </Button>
            </div>
          )}
        </div>
      );
  } else if (view.kind === "date" || view.kind === "range") {
    const start = view.kind === "date" ? view.date : view.start;
    const end = view.kind === "date" ? view.date : view.end;
    heading = start === end ? formatDate(start) : `${formatShortDate(start)} – ${formatShortDate(end)}`;
    const covering = draft.periods.find((p) => p.startDate && p.startDate <= end && p.endDate >= start && !(p.kind === "closed" && p.endDate === start && p.endTime === "00:00"));
    body = (
      <div className="flex flex-col gap-4">
        {start !== end && <p className="text-sm text-fg-secondary">{daysBetween(start, end) + 1} days</p>}
        {covering ? block(covering) : <p className="text-sm text-fg-secondary">Normal hours apply.</p>}
        {canEdit && (
          <div className="flex flex-col items-start gap-2">
            <Button variant="primary" onPress={() => onAddShutdown({ start, end })}>
              Add shutdown
            </Button>
            <Button variant="secondary" onPress={() => onAddHours({ start, end })}>
              Different opening hours
            </Button>
          </div>
        )}
      </div>
    );
  } else if (view.kind === "holiday" && holiday) {
    heading = holiday.name;
    const state = holidayState(holiday, draft.periods, timezone);
    const arranged = state.status === "selected" ? state.period : state.status === "covered" ? state.by : null;
    body = (
      <div className="flex flex-col gap-4">
        <div>
          <p className="text-sm text-fg">{formatDate(holiday.holidayDate)}</p>
          {holiday.regionalNote && <p className="text-sm text-fg-muted">{holiday.regionalNote}</p>}
        </div>
        {arranged ? (
          <div className="flex flex-col items-start gap-2">
            <StatusBadge tone={TONE[st(arranged)]}>{OWN_STATUS_LABEL[st(arranged)]}</StatusBadge>
            <p className="text-sm text-fg">
              We&apos;re closed{state.status === "covered" ? ` (covered by ${arrangementTitle(arranged, holidays)})` : ""}.
            </p>
            {editBtn(arranged.id)}
          </div>
        ) : (
          <p className="text-sm text-fg-secondary">No arrangement yet. Our phones follow normal hours unless you configure this holiday.</p>
        )}
        {canEdit && (
          <div>
            <Button variant={arranged ? "secondary" : "primary"} onPress={() => onConfigureHoliday(holiday.id)}>
              Configure holiday
            </Button>
          </div>
        )}
      </div>
    );
  } else if (view.kind === "arrangement" && period) {
    heading = arrangementTitle(period, holidays);
    const d = describeArrangement(period);
    body = (
      <div className="flex flex-col gap-4">
        <Facts
          items={[
            { label: "Dates", value: d.when },
            ...(d.detail ? [{ label: period.kind === "reduced_hours" ? "Opening hours" : "What happens", value: d.detail }] : []),
            { label: "Incoming calls", value: callText },
            {
              label: "Status",
              value: (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <StatusBadge tone={TONE[st(period)]}>{OWN_STATUS_LABEL[st(period)]}</StatusBadge>
                  <span className="text-fg-secondary">{NOTE[st(period)]}</span>
                </span>
              ),
            },
          ]}
        />
        {editBtn(period.id, true)}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-base font-medium text-fg">{heading}</h2>
        {view.kind !== "none" && (
          <Button size="2xs" variant="ghost" iconOnly aria-label="Clear selection" onPress={onClear}>
            <X />
          </Button>
        )}
      </div>
      {body}
    </div>
  );
}
