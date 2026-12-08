"use client";

import { Check, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { StatusBadge } from "@/components/ui/status-badge";
import { RequestSummary } from "@/components/portal/summary";
import type { PortalRequestRow } from "@/lib/portal/request-types";
import { formatInstant } from "@/lib/time";
import { canAmend, rowDates, rowStatus } from "./requests-view";

type Ctx = {
  timezone: string;
  locations: { id: string; name: string }[];
  phoneSystems: { id: string; name: string; phoneNumbers: string[] }[];
  businessName: string;
};

/** How far TranTech has actually got, derived only from the real implementation status. */
const STEPS = ["Request received", "Reviewed", "Set up", "Checked"] as const;
function stepsDone(status: string): number {
  switch (status) {
    case "awaiting_review":
    case "awaiting_clarification":
      return 1;
    case "ready_to_configure":
    case "assigned":
    case "configuration_in_progress":
      return 2;
    case "configured":
      return 3;
    case "verified":
    case "completed":
      return 4;
    default:
      return 0;
  }
}

// Print only the details: hide everything else on the page and flatten the overlay so it paginates.
const PRINT_CSS = `@media print {
  body > *:not(:has(.rd-print)) { display: none !important; }
  body > *:has(.rd-print), body > *:has(.rd-print) * { position: static !important; overflow: visible !important; height: auto !important; max-height: none !important; transform: none !important; box-shadow: none !important; backdrop-filter: none !important; background: transparent !important; }
  [role="dialog"]:has(.rd-print) > header, [role="dialog"]:has(.rd-print) > footer { display: none !important; }
}`;

function Timeline({ status }: { status: string }) {
  const done = stepsDone(status);
  const none = status === "not_started" || status === "no_change_required" || status === "cancelled";
  return (
    <div className="flex flex-col gap-group">
      {!none && (
        <ol className="flex flex-col gap-related">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-item text-base">
              <span
                className={`inline-flex size-5 items-center justify-center rounded-full text-xs ${i < done ? "bg-success-soft text-success-text" : "bg-subtle text-fg-muted"}`}
                aria-hidden
              >
                {i < done ? <Check className="size-3" /> : i + 1}
              </span>
              <span className={i < done ? "text-fg" : "text-fg-muted"}>
                {s}
                <span className="sr-only">{i < done ? " (done)" : " (not yet)"}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-sm text-fg-muted">
        {status === "no_change_required"
          ? "No changes are needed to your phone system."
          : status === "cancelled"
            ? "This request was cancelled. Nothing was changed on your phone system."
            : done >= 3
              ? "Your phone arrangements have been set up by TranTech."
              : "TranTech has not changed your phone system yet. This will show “Set up” once the changes have been made."}
      </p>
    </div>
  );
}

export function RequestDetails({ row, ctx, onClose, onAmend }: { row: PortalRequestRow | null; ctx: Ctx; onClose: () => void; onAmend?: () => void }) {
  if (!row) return null;
  const st = rowStatus(row);
  const summaryCtx = { timezone: ctx.timezone, locations: ctx.locations, phoneSystems: ctx.phoneSystems };
  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      variant="drawer"
      title={row.campaignName}
      description={`Reference ${row.reference}`}
      footer={() => (
        <>
          <Button leadingIcon={<Printer />} onPress={() => window.print()}>
            Print summary
          </Button>
          {onAmend && canAmend(row) && (
            <Button variant="primary" onPress={onAmend}>
              Change this request
            </Button>
          )}
        </>
      )}
    >
      <style>{PRINT_CSS}</style>
      <div className="rd-print flex flex-col gap-section">
        <div className="hidden print:block">
          <h1 className="text-xl font-medium">{ctx.businessName}</h1>
          <p className="text-base">
            {row.campaignName}, reference {row.reference}
          </p>
        </div>
        <section className="flex flex-col gap-group">
          <div className="flex flex-wrap items-center gap-item">
            <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
            <span className="text-sm text-fg-muted">{rowDates(row)}</span>
          </div>
          <p className="text-sm text-fg-muted">
            {row.submittedAt
              ? `Submitted ${formatInstant(row.submittedAt, row.timezone)}${row.revisionNumber && row.revisionNumber > 1 ? ` (version ${row.revisionNumber})` : ""}`
              : "Not submitted yet"}
          </p>
          {row.submittedAt && <Timeline status={row.implementationStatus} />}
        </section>
        {row.submittedDraft ? (
          <RequestSummary draft={row.submittedDraft} ctx={summaryCtx} />
        ) : (
          <p className="text-base text-fg-muted">{row.submittedAt ? "The details of this request can't be shown." : "Nothing has been sent to TranTech for this request yet."}</p>
        )}
      </div>
    </Modal>
  );
}
