import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { RequestStatusView } from "@/lib/staff/workflow";
import { PaneControls } from "./request-workspace";
import { RequestStatus } from "./shared";

/**
 * Breadcrumb, client name as the heading, one meta line (type · submitted), the one status, and the
 * compact controls (assignment, overflow). Everything else about the request lives in the tabs.
 */
export function RequestDetailHeader({
  businessName,
  campaignId,
  campaignName,
  meta,
  status,
  assignment,
  menu,
}: {
  businessName: string;
  campaignId: string;
  campaignName: string;
  /** e.g. "Closure request · Submitted 4 Dec 2026, 3:12 pm AEST · TT-1234 · Revision 2" */
  meta: string;
  status: RequestStatusView;
  assignment: ReactNode;
  menu: ReactNode;
}) {
  return (
    <header>
      <div className="flex items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm text-fg-muted">
          <PaneControls />
          <Link href="/app/requests" className="hidden rounded-xs outline-none hover:text-fg focus-visible:shadow-focus sm:inline">
            Requests
          </Link>
          <ChevronRight aria-hidden className="hidden size-3 shrink-0 sm:block" />
          <Link href={`/app/campaigns/${campaignId}`} className="truncate rounded-xs outline-none hover:text-fg focus-visible:shadow-focus">
            {campaignName}
          </Link>
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          {assignment}
          {menu}
        </div>
      </div>
      <h2 className="mt-2 truncate text-2xl font-semibold text-fg">{businessName}</h2>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <RequestStatus status={status} />
        <p className="text-sm text-fg-secondary">{meta}</p>
      </div>
    </header>
  );
}
