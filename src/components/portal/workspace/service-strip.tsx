import { Clock3, PhoneCall } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { arrangementTitle, describeArrangement } from "@/lib/portal/arrangements";
import { periodRange } from "@/lib/portal/overlap";
import type { HolidayOption } from "@/lib/portal/presets";
import type { PortalRequestRow } from "@/lib/portal/request-types";

export function serviceStatus(rows: PortalRequestRow[], holidays: HolidayOption[], now: number) {
  const submitted = rows.filter(row => row.submittedDraft && row.responseStatus !== "withdrawn" && row.implementationStatus !== "cancelled");
  const confirmed = submitted.filter(row => ["verified", "completed"].includes(row.implementationStatus));
  const upcoming = confirmed.flatMap(row => row.submittedDraft!.periods.flatMap(period => {
    const range = periodRange(period, row.timezone);
    return range && range.endsAt.getTime() > now ? [{ period, starts: range.startsAt.getTime() }] : [];
  })).sort((a, b) => a.starts - b.starts);
  if (upcoming.length) {
    const { period, starts } = upcoming[0];
    return { title: starts <= now ? "Holiday arrangements active" : "Holiday arrangements scheduled",
      description: arrangementTitle(period, holidays) + " · " + describeArrangement(period).when, pending: false };
  }
  const pending = submitted.find(row => row.submittedDraft!.operation !== "normal" && !["completed", "verified", "no_change_required"].includes(row.implementationStatus));
  if (pending) return { title: "Request submitted", description: "TranTech has received your request and will review it.", pending: true };
  return { title: "Normal phone service", description: "No holiday arrangements scheduled.", pending: false };
}

export function ServiceStrip({ rows, holidays, initialNow, action }: { rows: PortalRequestRow[]; holidays: HolidayOption[]; initialNow: number; action?: ReactNode }) {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const status = serviceStatus(rows, holidays, now);
  const Icon = status.pending ? Clock3 : PhoneCall;
  return (
    <section aria-label="Service status" className="mb-6 flex flex-col items-start sm:flex-row sm:items-center gap-x-4 gap-y-1 rounded-sm bg-subtle px-4 py-3">
      <div className="flex min-w-0 sm:flex-1 items-center gap-3">
        <Icon aria-hidden className={status.pending ? "size-5 shrink-0 text-info-text" : "size-5 shrink-0 text-success-text"} />
        <div className="flex flex-wrap items-baseline gap-x-3">
          <strong className="text-base font-semibold text-fg">{status.title}</strong>
          <span className="text-base text-fg-secondary">{status.description}</span>
        </div>
      </div>
      {action}
    </section>
  );
}
