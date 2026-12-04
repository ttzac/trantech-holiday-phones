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
  assignedName: string | null;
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

export const RequestListItem = memo(function RequestListItem({
  row,
  href,
  selected,
  tabbable,
  index,
  style,
}: {
  row: InboxRow;
  href: string;
  selected: boolean;
  tabbable: boolean;
  index: number;
  style: React.CSSProperties;
}) {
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
        <span className="truncate text-sm text-fg-secondary">
          {row.campaignName} · {requestTypeLabel(row.operation)}
        </span>
        <span className="flex items-center justify-between gap-3">
          <RequestStatus status={row.status} variant="dot" className="min-w-0" />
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
