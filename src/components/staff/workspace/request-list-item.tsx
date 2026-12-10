"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { requestTypeLabel } from "@/lib/staff/views";
import type { RequestStatusView } from "@/lib/staff/workflow";
import { cx } from "@/utils/cx";
import { RequestStatus } from "./shared";

export type InboxRow = {
  id: string;
  reference: string;
  businessName: string;
  campaignName: string;
  operation: string | null;
  timezone: string;
  submittedAt: string | null;
  closureStartsAt: string | null;
  closureFirst?: string | null;
  closureLast?: string | null;
  requiredBy?: string | null;
  requiredByState?: "overdue" | "soon" | null;
  assignedName: string | null;
  /** Something from the client nobody on the team has opened yet. */
  changed?: "new" | "amended" | null;
  flagged: boolean;
  flagLabel: string | null;
  implementationStatus: string;
  responseStatus: string;
  status: RequestStatusView;
};

function shortDate(iso: string | null, timeZone: string): string {
  if (!iso) return "Not submitted";
  const d = new Date(iso);
  const sameYear = new Intl.DateTimeFormat("en-AU", { timeZone, year: "numeric" }).format(d) === new Intl.DateTimeFormat("en-AU", { timeZone, year: "numeric" }).format(new Date());
  return new Intl.DateTimeFormat("en-AU", { timeZone, day: "numeric", month: "short", year: sameYear ? undefined : "numeric" }).format(d);
}

function ChangedChip({ kind }: { kind: "new" | "amended" }) {
  return (
    <span className={cx("inline-flex shrink-0 items-center rounded-full px-2 text-xs font-medium", kind === "amended" ? "bg-warning-soft text-warning-text" : "bg-accent-soft text-accent-text")}>
      {kind === "amended" ? "Client changed this" : "New"}
    </span>
  );
}

export const RequestListItem = memo(function RequestListItem({
  row,
  href,
  selected,
  tabbable,
  index,
  style,
  layout = "stack",
  compact = false,
}: {
  row: InboxRow;
  href: string;
  selected: boolean;
  tabbable: boolean;
  index: number;
  style: React.CSSProperties;
  layout?: "stack" | "table";
  /** A request is open beside the list: customer and status only. */
  compact?: boolean;
}) {
  if (layout === "table") return <TableRow row={row} href={href} selected={selected} tabbable={tabbable} index={index} style={style} />;
  return (
    <li style={style} className="absolute inset-x-0 top-0">
      <Link
        href={href}
        data-index={index}
        data-request-id={row.id}
        aria-current={selected ? "true" : undefined}
        tabIndex={tabbable ? 0 : -1}
        className={cx(
          "relative flex h-full flex-col justify-center gap-1 border-b border-line-subtle px-4 py-2.5 outline-none transition-colors duration-100",
          "focus-visible:z-10 focus-visible:shadow-[inset_0_0_0_2px_var(--color-accent)]",
          selected ? "bg-accent-soft" : "hover:bg-subtle active:bg-muted",
        )}
      >
        {selected && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-accent" />}
        <span className="flex items-baseline justify-between gap-3">
          <span className={cx("min-w-0 truncate text-base text-fg", selected ? "font-semibold" : "font-medium")}>{row.businessName}</span>
          <span className="tabular shrink-0 text-sm text-fg-muted">{shortDate(row.submittedAt, row.timezone)}</span>
        </span>
        <span className={cx("truncate text-sm text-fg-secondary", compact && "hidden")}>
          {row.campaignName} · {requestTypeLabel(row.operation)}
        </span>
        <span className="flex items-center justify-between gap-3">
          <RequestStatus status={row.status} variant="dot" className="min-w-0" />
          {row.changed && <ChangedChip kind={row.changed} />}
          {row.flagged && (
            <span className="inline-flex shrink-0 items-center gap-1 text-sm text-warning-text" title={row.flagLabel ?? undefined}>
              <TriangleAlert aria-hidden className="size-3.5" />
              <span className="sr-only">{row.flagLabel}</span>
            </span>
          )}
        </span>
      </Link>
    </li>
  );
});

/** Column template shared by the table header and rows. */
export const TABLE_COLUMNS = "grid-cols-[minmax(0,1.6fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)]";

function dayLabel(date: string | null | undefined): string {
  if (!date) return "";
  return new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00Z`));
}

export function closureLabel(first: string | null | undefined, last: string | null | undefined): string {
  if (!first) return "";
  return !last || last === first ? dayLabel(first) : `${dayLabel(first)} – ${dayLabel(last)}`;
}

const TableRow = memo(function TableRow({ row, href, selected, tabbable, index, style }: { row: InboxRow; href: string; selected: boolean; tabbable: boolean; index: number; style: React.CSSProperties }) {
  const closure = closureLabel(row.closureFirst, row.closureLast);
  return (
    <li style={style} className="absolute inset-x-0 top-0">
      <Link
        href={href}
        data-index={index}
        data-request-id={row.id}
        aria-current={selected ? "true" : undefined}
        tabIndex={tabbable ? 0 : -1}
        className={cx(
          "relative grid h-full items-center gap-x-4 border-b border-line-subtle px-4 text-base outline-none transition-colors duration-100",
          TABLE_COLUMNS,
          "focus-visible:z-10 focus-visible:shadow-[inset_0_0_0_2px_var(--color-accent)]",
          selected ? "bg-accent-soft" : "hover:bg-subtle active:bg-muted",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium text-fg">{row.businessName}</span>
          {row.changed && <ChangedChip kind={row.changed} />}
          {row.flagged && (
            <span className="inline-flex shrink-0 text-warning-text" title={row.flagLabel ?? undefined}>
              <TriangleAlert aria-hidden className="size-3.5" />
              <span className="sr-only">{row.flagLabel}</span>
            </span>
          )}
        </span>
        <span className="min-w-0 truncate text-fg-secondary">
          <span className="sr-only">Holiday: </span>
          {row.campaignName}
          <span className="text-fg-muted"> · {requestTypeLabel(row.operation)}</span>
        </span>
        <span className="tabular min-w-0 truncate text-fg-secondary">
          <span className="sr-only">Closure dates: </span>
          {closure || <span className="text-fg-muted">{row.operation === "normal" ? "Open as normal" : "Not set"}</span>}
        </span>
        <span className="tabular min-w-0 truncate text-fg-secondary">
          <span className="sr-only">Required by: </span>
          {row.requiredBy ? dayLabel(row.requiredBy) : <span className="text-fg-muted">—</span>}
          {row.requiredByState === "overdue" && <span className="ml-1.5 font-medium text-error-text">Overdue</span>}
          {row.requiredByState === "soon" && <span className="ml-1.5 font-medium text-warning-text">Due soon</span>}
        </span>
        <RequestStatus status={row.status} variant="dot" className="min-w-0" />
        <span className="min-w-0 truncate text-fg-secondary">
          <span className="sr-only">Technician: </span>
          {row.assignedName ?? <span className="text-fg-muted">Unassigned</span>}
        </span>
      </Link>
    </li>
  );
});
