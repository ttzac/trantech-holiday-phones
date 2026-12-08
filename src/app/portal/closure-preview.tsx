"use client";

import { ChevronDown, Clock, PhoneOff } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useId, useMemo, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { calendarMonths, dayStates, type DayState } from "@/lib/portal/arrangements";
import { closureSummary, type SummaryLine } from "@/lib/portal/closure-summary";
import type { Period } from "@/lib/portal/schema";
import { addDays, weekdayIndex } from "@/lib/time";
import { cx } from "@/utils/cx";

/**
 * Read-only reassurance beside the arrangements list: what the schedule adds up to, in words first,
 * then as a small calendar. The words carry everything, so the calendar is hidden from screen readers.
 * Below `lg` it sits behind a disclosure; from `lg` it is always open.
 */

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** Closure carries on through the end of the day / was already on at its start. */
const closedAtEnd = (s?: DayState) => s === "closed" || s === "closes";
const closedAtStart = (s?: DayState) => s === "closed" || s === "reopens";

/** Partial days: light band with diagonal hatching, so they differ from full closures without relying on colour. */
const HATCH: CSSProperties = {
  backgroundImage: "repeating-linear-gradient(135deg, color-mix(in oklab, var(--color-accent) 28%, transparent) 0 2px, transparent 2px 6px)",
};

const LEGEND: { key: "closed" | "partial" | "reduced"; label: string }[] = [
  { key: "closed", label: "Closed" },
  { key: "partial", label: "Closed part of the day" },
  { key: "reduced", label: "Different hours" },
];

export function ClosurePreview({ periods, timezone }: { periods: Period[]; timezone: string }) {
  const states = useMemo(() => dayStates(periods, timezone), [periods, timezone]);
  const months = useMemo(() => calendarMonths([...states.keys()], 3), [states]);
  const lines = useMemo(() => closureSummary(periods, timezone), [periods, timezone]);
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const regionId = useId();
  const headingId = useId();

  if (months.length === 0 || lines.length === 0) return null;

  const used = new Set(states.values());
  const present = { closed: used.has("closed"), partial: used.has("closes") || used.has("reopens"), reduced: used.has("reduced") };
  const t = { duration: reduce ? 0 : 0.22, ease: [0.32, 0.72, 0, 1] as const };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-item">
      <h2 id={headingId} className="text-lg font-semibold text-fg">
        Your closure calendar
      </h2>

      <Button
        variant="outline"
        className="h-auto min-h-11 w-full justify-between gap-item whitespace-normal py-2 text-left lg:hidden"
        aria-expanded={open}
        aria-controls={regionId}
        trailingIcon={<ChevronDown aria-hidden className={cx("shrink-0 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />}
        onPress={() => setOpen((o) => !o)}
      >
        <span className="min-w-0 flex-1 truncate text-fg">{lines[0].text}</span>
        <span className="shrink-0 font-normal text-fg-secondary">{open ? "Hide calendar" : "Show on a calendar"}</span>
      </Button>

      {/* Mounted always; from lg the important classes beat motion's inline height and visibility. */}
      <motion.div
        id={regionId}
        initial={false}
        animate={open ? { height: "auto", opacity: 1, visibility: "visible" } : { height: 0, opacity: 0, transitionEnd: { visibility: "hidden" } }}
        transition={t}
        className="overflow-hidden lg:visible! lg:h-auto! lg:overflow-visible! lg:opacity-100!"
      >
        <div className="flex flex-col gap-group pt-related lg:pt-0">
          <Summary lines={lines} />

          <div aria-hidden className="grid gap-group sm:grid-cols-2 lg:grid-cols-1">
            {months.map((m) => (
              <div key={m.key} className="flex flex-col gap-related">
                <p className="text-sm font-medium text-fg">{m.label}</p>
                <div className="grid grid-cols-7 gap-y-1 text-center">
                  {WEEKDAYS.map((d, i) => (
                    <span key={i} className="pb-1 text-xs text-fg-muted">
                      {d}
                    </span>
                  ))}
                  {m.cells.map((d, i) => (d ? <DayCell key={d} date={d} states={states} /> : <span key={`x${i}`} />))}
                </div>
              </div>
            ))}
          </div>

          <ul aria-hidden className="flex flex-wrap gap-x-item gap-y-related">
            {LEGEND.filter((l) => present[l.key]).map((l) => (
              <li key={l.key} className="flex items-center gap-related text-sm text-fg-secondary">
                <Swatch kind={l.key} />
                {l.label}
              </li>
            ))}
          </ul>
        </div>
      </motion.div>
    </section>
  );
}

function Summary({ lines }: { lines: SummaryLine[] }) {
  return (
    <ul className="flex flex-col gap-item">
      {lines.map((l, i) => {
        const Icon = l.kind === "closed" ? PhoneOff : Clock;
        return (
          <li key={i} className="flex gap-2">
            <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-muted" />
            <div className="flex min-w-0 flex-col gap-related">
              <p className="text-base font-medium text-fg">{l.text}</p>
              {l.detail && <p className="text-sm text-fg-secondary">{l.detail}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function DayCell({ date, states }: { date: string; states: Map<string, DayState> }) {
  const s = states.get(date);
  const col = weekdayIndex(date);
  const prev = col > 0 ? states.get(addDays(date, -1)) : undefined;
  const next = col < 6 ? states.get(addDays(date, 1)) : undefined;
  const day = Number(date.slice(8));

  if (!s) {
    return <span className="tabular flex h-9 items-center justify-center text-sm text-fg-secondary">{day}</span>;
  }

  // Adjacent cells join into one band; caps are rounded at block ends and row ends.
  const sameMonth = (other: string) => other.slice(0, 7) === date.slice(0, 7);
  const joinLeft = sameMonth(addDays(date, -1)) && (s === "reduced" ? prev === "reduced" : closedAtStart(s) && closedAtEnd(prev));
  const joinRight = sameMonth(addDays(date, 1)) && (s === "reduced" ? next === "reduced" : closedAtEnd(s) && closedAtStart(next));
  const partial = s === "closes" || s === "reopens";

  return (
    <span className="relative flex h-9 items-center justify-center">
      <span
        className={cx(
          "absolute inset-y-0.5",
          joinLeft ? "left-0" : "left-0.5 rounded-l-full",
          joinRight ? "right-0" : "right-0.5 rounded-r-full",
          s === "closed" && "bg-accent",
          partial && "bg-accent-soft",
          s === "reduced" && "bg-warning-soft",
        )}
        style={partial ? HATCH : undefined}
      />
      <span className={cx("tabular relative text-sm font-medium", s === "closed" ? "text-fg-inverse" : partial ? "text-accent-text" : "text-warning-text")}>{day}</span>
      {s === "reduced" && <span className="absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-warning" />}
    </span>
  );
}

function Swatch({ kind }: { kind: "closed" | "partial" | "reduced" }) {
  if (kind === "reduced") {
    return (
      <span className="relative inline-flex size-3 shrink-0 rounded-full bg-warning-soft">
        <span className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-warning" />
      </span>
    );
  }
  return <span className={cx("size-3 shrink-0 rounded-full", kind === "closed" ? "bg-accent" : "bg-accent-soft")} style={kind === "partial" ? HATCH : undefined} />;
}
