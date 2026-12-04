"use client";

import { Clock, PenLine, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { describePeriod } from "@/lib/portal/presets";
import type { Period, ValidationIssue } from "@/lib/portal/schema";
import { cx } from "@/utils/cx";

/**
 * Hide the browser's own clock button: the field already shows our icon, and two icons clip the
 * hh:mm AM segments. The segments themselves stay native, so typing and arrow keys work as usual.
 */
const TIME_INPUT = "tabular [&::-webkit-calendar-picker-indicator]:hidden";

/** A labelled group of fields. `min-w-0` stops a fieldset growing past its card. */
function FieldGroup({ legend, even, children }: { legend: string; even?: boolean; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-base font-medium text-fg">{legend}</legend>
      {/* Stacked on phones; two columns once there is room for date + time (or two dates) side by side. */}
      <div className={cx("grid gap-3", even ? "min-[28rem]:grid-cols-2" : "min-[28rem]:grid-cols-[minmax(0,1fr)_10rem]")}>{children}</div>
    </fieldset>
  );
}

function TimeField({ label, value, onChange, isInvalid }: { label: string; value: string; onChange: (v: string) => void; isInvalid: boolean }) {
  return <Input aria-label={label} icon={<Clock aria-hidden />} type="time" inputClassName={TIME_INPUT} value={value} onChange={onChange} isInvalid={isInvalid} />;
}

export function PeriodEditor({ period: p, index, timezone, today, marks, onChange, onRemove, issues, overlaps = false }: { period: Period; index: number; timezone: string; today: string; marks: Record<string, string>; onChange: (patch: Partial<Period>) => void; onRemove: () => void; issues: ValidationIssue[]; overlaps?: boolean }) {
  const err = (field: string) => issues.find((i) => i.path === `periods.${index}.${field}`)?.message ?? null;
  return (
    <div className={cx("rounded-md border bg-surface p-4 sm:p-5", issues.length ? "border-error-border" : overlaps ? "border-warning" : "border-line")}>
      <div className="mb-5 flex items-center justify-between gap-3">
        <SegmentedControl
          aria-label="Type of change"
          value={p.kind}
          options={[
            { id: "closed", label: "Closed" },
            { id: "reduced_hours", label: "Reduced hours" },
          ]}
          onChange={(id) => {
            const k = id as Period["kind"];
            onChange(k === "closed" ? { kind: k, startTime: p.startTime || "17:00", endTime: p.endTime || "08:30" } : { kind: k, dailyOpen: p.dailyOpen || "09:00", dailyClose: p.dailyClose || "13:00" });
          }}
        />
        <Button variant="ghost" size="sm" iconOnly className="shrink-0" onPress={onRemove} aria-label={`Remove ${p.label || "these dates"}`}>
          <Trash2 strokeWidth={1.75} aria-hidden />
        </Button>
      </div>

      <Input icon={<PenLine aria-hidden />} label="Name (optional)" value={p.label} maxLength={80} placeholder={p.kind === "closed" ? "Christmas break" : "Holiday hours"} onChange={(v) => onChange({ label: v })} />

      {p.kind === "closed" ? (
        <div className="mt-5 grid gap-5">
          <FieldGroup legend="Closes">
            <DatePicker aria-label="Closing date" min={today} value={p.startDate} marks={marks} onChange={(v) => onChange({ startDate: v, endDate: p.endDate && p.endDate >= v ? p.endDate : v })} isInvalid={Boolean(err("startDate"))} />
            <TimeField label="Closing time" value={p.startTime} onChange={(v) => onChange({ startTime: v })} isInvalid={Boolean(err("startTime"))} />
          </FieldGroup>
          <FieldGroup legend="Reopens">
            <DatePicker aria-label="Reopening date" min={p.startDate || today} value={p.endDate} marks={marks} onChange={(v) => onChange({ endDate: v })} isInvalid={Boolean(err("endDate"))} />
            <TimeField label="Reopening time" value={p.endTime} onChange={(v) => onChange({ endTime: v })} isInvalid={Boolean(err("endTime"))} />
          </FieldGroup>
        </div>
      ) : (
        <div className="mt-5 grid gap-5">
          <FieldGroup even legend="From and to (inclusive)">
            <DatePicker aria-label="First day" min={today} value={p.startDate} marks={marks} onChange={(v) => onChange({ startDate: v, endDate: p.endDate && p.endDate >= v ? p.endDate : v })} isInvalid={Boolean(err("startDate"))} />
            <DatePicker aria-label="Last day" min={p.startDate || today} value={p.endDate} marks={marks} onChange={(v) => onChange({ endDate: v })} isInvalid={Boolean(err("endDate"))} />
          </FieldGroup>
          <FieldGroup even legend="Open each day">
            <TimeField label="Opening time" value={p.dailyOpen} onChange={(v) => onChange({ dailyOpen: v })} isInvalid={Boolean(err("dailyOpen"))} />
            <TimeField label="Closing time" value={p.dailyClose} onChange={(v) => onChange({ dailyClose: v })} isInvalid={Boolean(err("dailyClose"))} />
          </FieldGroup>
        </div>
      )}

      {issues.length > 0 ? (
        <p className="mt-4 text-base font-medium text-error-text">{issues[0].message}</p>
      ) : (
        <>
          <p className="mt-4 text-base text-fg-secondary">{describePeriod(p, timezone)}</p>
          {overlaps && <p className="mt-1 text-sm font-medium text-warning-text">Overlaps another date range</p>}
        </>
      )}
    </div>
  );
}
