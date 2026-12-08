"use client";

import { History } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import type { PortalRequestRow } from "@/lib/portal/request-types";
import { RequestList, splitRequests } from "./requests-view";

/** Past or finished requests, newest first. Read-only: View, and Print (opens the details, which then prints). */
export function HistoryView({
  rows,
  today,
  onOpen,
  onPrint,
}: {
  rows: PortalRequestRow[];
  today: string;
  onOpen: (reference: string) => void;
  /** Open the details for this reference and print them. */
  onPrint: (reference: string) => void;
}) {
  const { past } = splitRequests(rows, today);
  if (past.length === 0) {
    return <EmptyState icon={<History />} title="No past requests" description="Requests from earlier campaigns will appear here once they are finished." />;
  }
  return <RequestList rows={past} label="Request history" onOpen={onOpen} onPrint={onPrint} />;
}
