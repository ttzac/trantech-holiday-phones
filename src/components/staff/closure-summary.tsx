import { ArrowRight, Clock, Globe, PhoneCall } from "lucide-react";
import type { ClosurePeriod, ClosureView, Moment } from "@/lib/staff/closure";
import { cx } from "@/utils/cx";

/**
 * The visual centrepiece of a request: when the phones close, when they reopen, for how long, in whose
 * timezone. Pure presentation of a ClosureView (computed from the real revision). Glow is plain CSS
 * gradients, no JavaScript, no animation, no images.
 */

function Stamp({ label, m, align = "left" }: { label: string; m: Moment | null; align?: "left" | "right" }) {
  return (
    <div className={cx("min-w-0", align === "right" && "sm:text-right")}>
      <p className="text-label text-fg-inverse/60">{label}</p>
      {m ? (
        <>
          <p className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-fg-inverse">
            {m.weekday} {m.day} {m.month}
            <span className="ml-2 text-base font-normal text-fg-inverse/60">{m.date.slice(0, 4)}</span>
          </p>
          <p className="tabular text-lg text-fg-inverse/85">{m.time}</p>
        </>
      ) : (
        <p className="mt-1 text-lg text-fg-inverse/60">Not set</p>
      )}
    </div>
  );
}

function Chip({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-fg-inverse/10 px-3 text-sm font-medium text-fg-inverse ring-1 ring-inset ring-fg-inverse/15 [&_svg]:size-3.5">
      {icon}
      {children}
    </span>
  );
}

function PeriodRow({ p }: { p: ClosurePeriod }) {
  const title = p.label || (p.kind === "reduced_hours" ? "Reduced hours" : "Closure");
  const span = p.start && p.end ? (p.singleDay && p.start.date === p.end.date ? `${p.start.weekday} ${p.start.day} ${p.start.month}` : `${p.start.weekday} ${p.start.day} ${p.start.month}, ${p.start.time}  →  ${p.end.weekday} ${p.end.day} ${p.end.month}, ${p.end.time}`) : "Dates not set";
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 text-base first:pt-0 last:pb-0">
      <span className="min-w-0 font-medium text-fg-inverse">{title}</span>
      <span className="tabular text-fg-inverse/75">
        {p.kind === "reduced_hours" && p.hours ? `${p.hours} · ` : ""}
        {span}
        {p.duration ? ` · ${p.duration}` : ""}
      </span>
    </li>
  );
}

export function ClosureSummary({ view, className }: { view: ClosureView; className?: string }) {
  const { mode } = view;
  const tz = (
    <Chip icon={<Globe aria-hidden />}>
      {view.timezone.abbreviation} · {view.timezone.name} time
    </Chip>
  );

  const shell = cx(
    "relative isolate overflow-hidden rounded-xl bg-linear-to-br from-closure-from to-closure-to p-5 text-fg-inverse shadow-card sm:p-6",
    className,
  );
  const glow = (
    <>
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-24 -z-10 size-72 rounded-full bg-cyan/25 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-28 left-1/4 -z-10 size-64 rounded-full bg-accent/40 blur-3xl" />
    </>
  );

  if (mode === "none") {
    return (
      <section aria-label="Closure summary" className={cx("rounded-xl border border-dashed border-line-strong bg-subtle p-5 text-base text-fg-secondary", className)}>
        The client hasn&apos;t chosen dates yet.
      </section>
    );
  }

  if (mode === "normal") {
    return (
      <section aria-label="Closure summary" className={shell}>
        {glow}
        <p className="text-label text-fg-inverse/60">Operating hours</p>
        <p className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <PhoneCall aria-hidden className="size-6 text-cyan" /> Open as normal
        </p>
        <p className="mt-1 text-base text-fg-inverse/75">No closure and no phone changes. Nothing to configure.</p>
      </section>
    );
  }

  const first = view.periods[0];
  const multiple = view.periods.length > 1;
  const reduced = mode === "reduced";
  const single = !multiple && first?.singleDay && first.start && first.end && first.start.date === first.end.date;
  const startLabel = reduced ? "Reduced hours start" : mode === "custom" ? "First change" : "Closes";
  const endLabel = reduced ? "Back to normal after" : mode === "custom" ? "Last change ends" : "Reopens";

  return (
    <section aria-label="Closure summary" className={shell}>
      {glow}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-label text-fg-inverse/60">{reduced ? "Reduced hours" : mode === "custom" ? "Closures and reduced hours" : multiple ? `${view.periods.length} closure periods` : first?.label || "Closure"}</p>
        {tz}
      </div>

      {single && !reduced ? (
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <p className="text-3xl font-semibold leading-tight tracking-tight">
              {first!.start!.weekday} {first!.start!.day} {first!.start!.month}
              <span className="ml-2 text-lg font-normal text-fg-inverse/60">{first!.start!.date.slice(0, 4)}</span>
            </p>
            <p className="tabular mt-0.5 text-lg text-fg-inverse/85">{first!.start!.time} → {first!.end!.time}</p>
          </div>
          <Chip icon={<Clock aria-hidden />}>Closed all day</Chip>
        </div>
      ) : (
        <div className="mt-4 grid items-center gap-4 sm:grid-cols-[1fr_auto_1fr] sm:gap-6">
          <Stamp label={startLabel} m={view.closes} />
          <div className="flex items-center gap-3 sm:flex-col sm:gap-1.5">
            <span aria-hidden className="hidden h-px w-16 bg-linear-to-r from-transparent via-fg-inverse/50 to-transparent sm:block" />
            <ArrowRight aria-hidden className="size-5 rotate-90 text-cyan sm:rotate-0" />
            {view.totalDuration && (
              <span className="tabular rounded-full bg-fg-inverse px-3 py-1 text-sm font-semibold text-closure-from">{view.totalDuration}</span>
            )}
          </div>
          <Stamp label={endLabel} m={view.opens} align="right" />
        </div>
      )}

      {reduced && first?.hours && (
        <p className="mt-4 flex items-center gap-2 text-base text-fg-inverse/90">
          <Clock aria-hidden className="size-4 text-cyan" /> Open {first.hours}; callers get the holiday greeting outside those hours.
        </p>
      )}

      {(multiple || mode === "custom") && view.periods.length > 0 && (
        <ul className="mt-5 divide-y divide-fg-inverse/15 border-t border-fg-inverse/15 pt-4">
          {view.periods.map((p) => (
            <PeriodRow key={p.id} p={p} />
          ))}
        </ul>
      )}

      {view.customHours && (
        <p className="mt-4 whitespace-pre-line border-t border-fg-inverse/15 pt-4 text-base text-fg-inverse/90">
          <span className="text-label mb-1 block text-fg-inverse/60">Hours notes</span>
          {view.customHours}
        </p>
      )}
    </section>
  );
}
