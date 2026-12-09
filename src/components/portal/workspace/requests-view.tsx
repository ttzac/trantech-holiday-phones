"use client";

import { ClipboardList, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Cell, Column, Row, Table, TableBody, TableContainer, TableHeader } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { IMPLEMENTATION_STATUS, type Tone } from "@/lib/labels";
import { daysFromShutdown } from "@/lib/portal/arrangements";
import type { PortalRequestRow } from "@/lib/portal/request-types";
import { formatInstant, formatShortDate } from "@/lib/time";

/** A request is "mine" (active) when it is the session's own, its campaign has not ended, or it is not yet completed or cancelled. */
export function isActiveRow(r: PortalRequestRow, today: string): boolean {
  return r.current || r.campaignPeriodEnd >= today || !["completed", "cancelled"].includes(r.implementationStatus);
}

export function splitRequests(rows: PortalRequestRow[], today: string) {
  const active = rows.filter((r) => isActiveRow(r, today));
  const past = rows.filter((r) => !isActiveRow(r, today));
  // Current first, then upcoming (soonest campaign first).
  active.sort((a, b) => Number(b.current) - Number(a.current) || a.campaignPeriodStart.localeCompare(b.campaignPeriodStart));
  past.sort((a, b) => b.campaignPeriodEnd.localeCompare(a.campaignPeriodEnd));
  return { active, past };
}

export function rowDates(r: PortalRequestRow): string {
  const d = r.submittedDraft;
  if (!d) return "No dates yet";
  if (d.operation === "normal") return "Normal phone arrangements";
  const periods = d.periods.filter((p) => p.startDate && p.endDate);
  if (periods.length === 0) return "No dates yet";
  const start = periods.map((p) => p.startDate).sort()[0]!;
  // Closures run to the start of the day they reopen, so show the last day closed (what the calendar shows).
  const end = periods.map((p) => (p.kind === "closed" ? daysFromShutdown(p).last : p.endDate)).sort().at(-1)!;
  return start === end ? formatShortDate(start) : `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

export function rowStatus(r: PortalRequestRow): { label: string; tone: Tone } {
  if (r.current && !r.submittedAt) return { label: "Draft — not sent yet", tone: "neutral" };
  const s = IMPLEMENTATION_STATUS[r.implementationStatus];
  return s ? { label: s.clientLabel, tone: s.tone } : { label: "Received", tone: "neutral" };
}

export function rowSubmitted(r: PortalRequestRow): string {
  return r.submittedAt ? formatInstant(r.submittedAt, r.timezone, false) : "—";
}

export function canAmend(r: PortalRequestRow): boolean {
  return r.current && r.responseStatus !== "withdrawn";
}

function RowActions({ row, onOpen, onAmend, onPrint }: { row: PortalRequestRow; onOpen: (ref: string) => void; onAmend?: () => void; onPrint?: (ref: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onPress={() => onOpen(row.reference)}>
        View<span className="sr-only"> {row.campaignName}</span>
      </Button>
      {onAmend && canAmend(row) && (
        <Button size="sm" onPress={onAmend}>
          Amend<span className="sr-only"> {row.campaignName}</span>
        </Button>
      )}
      {onPrint && (
        <Button size="sm" onPress={() => onPrint(row.reference)}>
          Print<span className="sr-only"> {row.campaignName}</span>
        </Button>
      )}
    </div>
  );
}

/** Table on wider screens, stacked rows on phones. Shared by My requests and History. */
export function RequestList({
  rows,
  label,
  onOpen,
  onAmend,
  onPrint,
}: {
  rows: PortalRequestRow[];
  label: string;
  onOpen: (ref: string) => void;
  onAmend?: () => void;
  onPrint?: (ref: string) => void;
}) {
  return (
    <>
      <ul className="flex flex-col divide-y divide-line-subtle sm:hidden" aria-label={label}>
        {rows.map((r) => {
          const st = rowStatus(r);
          return (
            <li key={r.reference} className="flex flex-col gap-related py-group">
              <div className="flex flex-col items-start gap-related">
                <p className="min-w-0 font-medium text-fg">{r.campaignName}</p>
                <StatusBadge tone={st.tone} className="max-w-full">{st.label}</StatusBadge>
              </div>
              <p className="text-sm text-fg-muted">{rowDates(r)}</p>
              <p className="text-sm text-fg-muted">Submitted {rowSubmitted(r)}</p>
              <RowActions row={r} onOpen={onOpen} onAmend={onAmend} onPrint={onPrint} />
            </li>
          );
        })}
      </ul>
      <TableContainer className="hidden sm:block">
        <Table aria-label={label}>
          <TableHeader>
            <Column isRowHeader>Arrangement</Column>
            <Column>Dates</Column>
            <Column>Status</Column>
            <Column>Submitted</Column>
            <Column>Actions</Column>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const st = rowStatus(r);
              return (
                <Row key={r.reference} id={r.reference}>
                  <Cell className="font-medium">{r.campaignName}</Cell>
                  <Cell>{rowDates(r)}</Cell>
                  <Cell>
                    <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                  </Cell>
                  <Cell className="whitespace-nowrap text-fg-muted">{rowSubmitted(r)}</Cell>
                  <Cell>
                    <RowActions row={r} onOpen={onOpen} onAmend={onAmend} onPrint={onPrint} />
                  </Cell>
                </Row>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}

export function RequestsView({
  rows,
  today,
  onOpen,
  onAmend,
  onAddArrangements,
}: {
  rows: PortalRequestRow[];
  today: string;
  onOpen: (reference: string) => void;
  onAmend: () => void;
  onAddArrangements: () => void;
}) {
  const { active } = splitRequests(rows, today);
  if (active.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        title="No requests yet"
        description="Tell us when you will be closed or open different hours and we will take care of your phones."
        actions={
          <Button variant="primary" leadingIcon={<Plus />} onPress={onAddArrangements}>
            Add arrangements
          </Button>
        }
      />
    );
  }
  return <RequestList rows={active} label="My requests" onOpen={onOpen} onAmend={onAmend} />;
}
