import { formatInstant } from "@/lib/time";

export type TimelineEvent = { key: string; at: Date; label: string; actor: string; reason: string | null };

/** One list, newest first: status changes and revisions together. */
export function ActivityTimeline({ events, timezone }: { events: TimelineEvent[]; timezone: string }) {
  if (events.length === 0) return <p className="text-base text-fg-muted">No activity yet.</p>;
  return (
    <ol className="relative flex flex-col gap-4 border-l border-line pl-5">
      {events.map((e) => (
        <li key={e.key} className="relative text-base">
          <span aria-hidden className="absolute -left-[25px] top-1.5 size-2 rounded-full bg-line-strong ring-4 ring-surface" />
          <p className="text-fg">
            {e.label}
            <span className="text-fg-muted"> · {e.actor}</span>
          </p>
          {e.reason && <p className="text-fg-secondary">{e.reason}</p>}
          <p className="tabular text-sm text-fg-muted">{formatInstant(e.at, timezone)}</p>
        </li>
      ))}
    </ol>
  );
}
