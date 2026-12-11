import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { CALL_OPTION_LABELS } from "@/lib/portal/schema";
import { arrangementTitle, describeArrangement } from "@/lib/portal/arrangements";
import type { Period } from "@/lib/portal/schema";
import type { PeriodChange, RevisionDiff } from "@/lib/staff/revision-diff";
import { cx } from "@/utils/cx";

function Arrangement({ p, strike }: { p: Period; strike?: boolean }) {
  const d = describeArrangement(p);
  return (
    <div className={cx("min-w-0", strike && "text-fg-muted line-through")}>
      <p className="font-medium">{arrangementTitle(p)}</p>
      <p className="tabular text-sm text-fg-secondary">{d.when}{d.detail ? ` · ${d.detail}` : ""}</p>
      <p className="text-sm text-fg-secondary">{p.calls ? CALL_OPTION_LABELS[p.calls.option] : "Use default call handling"}</p>
      {p.calls?.option === "forward" && <p className="text-sm text-fg-secondary">{p.calls.forwardNumber}</p>}
      {p.calls?.instructions.trim() && <p className="whitespace-pre-line text-sm text-fg-secondary">{p.calls.instructions}</p>}
      {p.calls?.greetingText?.trim() && <p className="line-clamp-3 whitespace-pre-line text-sm text-fg-secondary">Greeting: {p.calls.greetingText}</p>}
    </div>
  );
}

function PeriodRow({ c }: { c: PeriodChange }) {
  if (c.type === "unchanged") {
    return (
      <li className="py-3 first:pt-0 last:pb-0">
        <Arrangement p={c.after} />
      </li>
    );
  }
  if (c.type === "added") {
    return (
      <li className="flex items-start justify-between gap-3 rounded-sm bg-success-soft px-3 py-2">
        <div className="min-w-0"><p className="text-label text-fg-muted">Requested change</p><Arrangement p={c.after} /></div>
        <StatusBadge tone="success">Added</StatusBadge>
      </li>
    );
  }
  if (c.type === "removed") {
    return (
      <li className="flex items-start justify-between gap-3 rounded-sm bg-error-soft px-3 py-2">
        <div className="min-w-0"><p className="text-label text-fg-muted">Previously set up</p><Arrangement p={c.before} strike /></div>
        <StatusBadge tone="danger">Removed</StatusBadge>
      </li>
    );
  }
  return (
    <li className="grid gap-2 rounded-sm bg-warning-soft px-3 py-2 sm:grid-cols-2">
      <div className="min-w-0"><p className="text-label text-fg-muted">Previously set up</p><Arrangement p={c.before} /></div>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-label text-fg-muted">Requested change</p><Arrangement p={c.after} /></div>
        <StatusBadge tone="warning">Changed</StatusBadge>
      </div>
    </li>
  );
}

function ValueRow({ label, change, show }: { label: string; change: { changed: boolean; before: string; after: string }; show?: (v: string) => string }) {
  if (!change.changed) return null;
  const f = show ?? ((v: string) => v || "None");
  return (
    <div className="grid gap-1 rounded-sm bg-warning-soft px-3 py-2 sm:grid-cols-[148px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-fg-muted">{label} <StatusBadge tone="warning">Changed</StatusBadge></dt>
      <dd className="min-w-0 text-base text-fg">
        <p className="text-fg-muted line-through">{f(change.before)}</p>
        <p>{f(change.after)}</p>
      </dd>
    </div>
  );
}

/** What changed since the previous revision, with the previously set up arrangements kept in view. */
export function RevisionChanges({ diff, revisionNumber, previousNumber }: { diff: RevisionDiff; revisionNumber: number; previousNumber: number }) {
  return (
    <Panel title={`Revision ${revisionNumber}: changes since revision ${previousNumber}`} description={diff.hasChanges ? "Highlighted items differ from what was previously set up." : "Nothing a technician needs to redo. Contact or note details may have changed."}>
      <ul className="flex flex-col gap-2">
        {diff.periods.map((c, i) => (
          <PeriodRow key={`${(c.after ?? c.before).id}-${i}`} c={c} />
        ))}
        {diff.periods.length === 0 && <li className="text-base text-fg-muted">No dated arrangements in either revision.</li>}
      </ul>
      <dl className="mt-3 flex flex-col gap-2">
        <ValueRow label="Call handling" change={diff.callOption} show={(v) => (v ? (CALL_OPTION_LABELS as Record<string, string>)[v] ?? v : "Not specified")} />
        <ValueRow label="Forward number" change={diff.forwardNumber} />
        <ValueRow label="Instructions" change={diff.callInstructions} />
        <ValueRow label="Greeting" change={diff.greeting} show={(v) => (v.startsWith("audio:") ? "Audio greeting" : v || "None")} />
        <ValueRow label="Client notes" change={diff.notes} />
      </dl>
    </Panel>
  );
}
