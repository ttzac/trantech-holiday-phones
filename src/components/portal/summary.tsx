import type { ReactNode } from "react";
import { ArrowRight, CalendarDays, CalendarX2, Clock, MessageSquareQuote, PhoneIncoming, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { periodDays } from "@/lib/portal/presets";
import { CALL_OPTION_LABELS, draftNeedsRequestGreeting, type Draft, type Period } from "@/lib/portal/schema";
import { checkForwardingNumber } from "@/lib/phone";
import { formatDuration } from "@/lib/portal/audio";
import { addDays, daysBetween, formatDate, formatShortDate, formatTime, timezoneLabel } from "@/lib/time";

type Ctx = {
  timezone: string;
  locations: { id: string; name: string }[];
  phoneSystems: { id: string; name: string; phoneNumbers: string[] }[];
};

/** The one-line answer for the Dates section, e.g. "Closed 24 Dec – 2 Jan" or "Different hours on 3 days". */
function datesAnswer(draft: Draft): string {
  if (!draft.operation) return "Not answered yet";
  if (draft.operation === "normal") return "No changes: open as normal";
  const set = draft.periods.filter((p) => p.startDate && p.endDate);
  const closures = set.filter((p) => p.kind !== "reduced_hours");
  const reduced = set.filter((p) => p.kind === "reduced_hours");
  const parts: string[] = [];
  if (closures.length === 1) {
    const c = closures[0];
    const allDay = c.startTime === "00:00" && c.endTime === "00:00" && c.endDate > c.startDate;
    const last = allDay ? addDays(c.endDate, -1) : c.endDate;
    parts.push(c.startDate === last ? `Closed ${formatShortDate(c.startDate)}` : `Closed ${formatShortDate(c.startDate)} – ${formatShortDate(last)}`);
  } else if (closures.length > 1) parts.push(`Closed on ${closures.length} dates`);
  if (reduced.length > 0) {
    const days = reduced.reduce((n, p) => n + daysBetween(p.startDate, p.endDate) + 1, 0);
    parts.push(`Different hours on ${days} ${days === 1 ? "day" : "days"}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "Dates not set yet";
}

/**
 * One independent section of the summary. Icon, heading and edit action share a single row;
 * the content hangs from the heading's left edge. Sections are separated by space, not rules.
 */
function Section({ title, icon, onEdit, children }: { title: string; icon: ReactNode; onEdit?: () => void; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-item gap-y-item">
      <span className="flex h-6 items-center text-fg-muted [&_svg]:size-4" aria-hidden>
        {icon}
      </span>
      <div className="flex min-h-6 items-center justify-between gap-item">
        <h3 className="text-base font-medium text-fg">{title}</h3>
        {onEdit && (
          <LinkButton size="sm" onPress={onEdit}>
            Edit<span className="sr-only"> {title.toLowerCase()}</span>
          </LinkButton>
        )}
      </div>
      <div className="col-start-2 flex min-w-0 flex-col gap-group text-base text-fg">{children}</div>
    </section>
  );
}

/** A label with the value (and any supporting text) that belongs to it, held close together. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-related">
      <p className="text-sm text-fg-secondary">{label}</p>
      {children}
    </div>
  );
}

/** Free text the client typed. Typography, not a box, sets it apart. */
function Typed({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Field label={label}>
      <p className="whitespace-pre-line text-fg [overflow-wrap:anywhere]">{children}</p>
    </Field>
  );
}

/** The two dates that matter most: when the phones close and when they reopen. */
function Moment({ caption, date, time }: { caption: string; date: string; time: string }) {
  return (
    <Field label={caption}>
      <p className="text-base font-medium text-fg">{formatDate(date, { year: false })}</p>
      <p className="text-base text-fg-secondary">{time === "00:00" ? "Start of the day" : formatTime(time)}</p>
    </Field>
  );
}

const momentLabel = (date: string, time: string) => `${formatShortDate(date)}${time && time !== "00:00" ? `, ${formatTime(time)}` : ""}`;

/** One closure or hours change on a single glanceable row: what, when, and for how long. */
function PeriodRow({ period: p, timezone }: { period: Period; timezone: string }) {
  const reduced = p.kind === "reduced_hours";
  const set = p.startDate && p.endDate;
  const allDay = p.startTime === "00:00" && p.endTime === "00:00" && p.endDate > p.startDate;
  const last = allDay ? addDays(p.endDate, -1) : p.endDate;
  const days = reduced ? daysBetween(p.startDate, p.endDate) + 1 : periodDays(p, timezone);
  const when = !set
    ? "Dates not set yet"
    : reduced
      ? p.startDate === p.endDate ? formatShortDate(p.startDate) : `${formatShortDate(p.startDate)} – ${formatShortDate(p.endDate)}`
      : allDay
        ? p.startDate === last ? formatShortDate(p.startDate) : `${formatShortDate(p.startDate)} – ${formatShortDate(last)}`
        : `${momentLabel(p.startDate, p.startTime)} – ${momentLabel(p.endDate, p.endTime)}`;
  const kind = reduced ? (p.dailyOpen && p.dailyClose ? `Open ${formatTime(p.dailyOpen)} – ${formatTime(p.dailyClose)}` : "Different hours") : "Closed";
  const length = days !== null && days >= 1 ? `${days} ${days === 1 ? "day" : "days"}` : null;
  return (
    <li className="flex items-center gap-3 rounded-md bg-subtle px-3 py-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface text-fg-secondary shadow-button [&_svg]:size-[18px]" aria-hidden>
        {reduced ? <Clock /> : <CalendarX2 />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium text-fg">{when}</p>
        <p className="text-sm text-fg-muted">
          {p.label ? `${p.label} · ` : ""}
          {kind}
          {length ? ` · ${length}` : ""}
        </p>
        {p.calls && (
          <p className="text-sm text-fg-muted">
            Calls: {CALL_OPTION_LABELS[p.calls.option]}
            {p.calls.option === "forward" && p.calls.forwardNumber ? ` (${p.calls.forwardNumber})` : ""}
          </p>
        )}
        {p.calls?.greetingText?.trim() && <p className="line-clamp-2 whitespace-pre-line text-sm text-fg-muted">Greeting: {p.calls.greetingText}</p>}
      </div>
    </li>
  );
}

function Period({ period: p, timezone }: { period: Period; timezone: string }) {
  const reduced = p.kind === "reduced_hours";
  const days = reduced ? null : periodDays(p, timezone);
  const title = p.label || (reduced ? "Different opening hours" : "Closure");
  const datesSet = p.startDate && p.endDate;

  return (
    <li className="flex flex-col gap-item">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-related">
        <span className="font-medium text-fg">{title}</span>
        <Badge size="sm" tone={reduced ? "info" : "neutral"}>
          {reduced ? "Different hours" : "Closed"}
        </Badge>
        {days !== null && days >= 1 && (
          <span className="text-sm text-fg-muted tabular">
            {days} {days === 1 ? "day" : "days"}
          </span>
        )}
      </div>

      {!datesSet ? (
        <p className="text-fg-secondary">Dates not set yet</p>
      ) : reduced ? (
        <div className="grid gap-item @md:grid-cols-2">
          <Field label="Dates">
            <p className="text-base font-medium text-fg">
              {p.startDate === p.endDate ? formatDate(p.startDate, { year: false }) : `${formatShortDate(p.startDate)} – ${formatShortDate(p.endDate)}`}
            </p>
          </Field>
          <Field label="Open each day">
            <p className="text-base font-medium text-fg">{p.dailyOpen && p.dailyClose ? `${formatTime(p.dailyOpen)} – ${formatTime(p.dailyClose)}` : "Hours not set"}</p>
          </Field>
        </div>
      ) : p.startTime === "00:00" && p.endTime === "00:00" && p.endDate > p.startDate ? (
        <Field label="Closed all day">
          <p className="text-base font-medium text-fg">
            {addDays(p.endDate, -1) === p.startDate ? formatDate(p.startDate, { year: false }) : `${formatShortDate(p.startDate)} – ${formatShortDate(addDays(p.endDate, -1))}`}
          </p>
        </Field>
      ) : p.startTime && p.endTime ? (
        <div className="grid gap-item @md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @md:items-start">
          <Moment caption="Closes" date={p.startDate} time={p.startTime} />
          <ArrowRight className="mt-7 hidden size-4 text-fg-disabled @md:block" aria-hidden />
          <Moment caption="Reopens" date={p.endDate} time={p.endTime} />
        </div>
      ) : (
        <p className="text-base font-medium text-fg">
          {formatShortDate(p.startDate)} – {formatShortDate(p.endDate)}
        </p>
      )}
      {p.calls && (
        <Field label="Incoming calls for this period">
          <p>{CALL_OPTION_LABELS[p.calls.option]}</p>
          {p.calls.option === "forward" && <p>Forward to {p.calls.forwardNumber}</p>}
          {p.calls.instructions.trim() && <p className="whitespace-pre-wrap">{p.calls.instructions}</p>}
          {p.calls.greetingText?.trim() && <blockquote className="mt-related whitespace-pre-line border-l-2 border-accent pl-item text-base text-fg">“{p.calls.greetingText}”</blockquote>}
        </Field>
      )}
    </li>
  );
}

/** The exact arrangement a client is asking for. Used on review, confirmation and status screens. */
export function RequestSummary({ draft, ctx, onEdit, audioSrc, compact }: { draft: Draft; ctx: Ctx; onEdit?: (step: 1 | 2 | 3 | 4) => void; audioSrc?: string; compact?: boolean }) {
  const edit = (s: 1 | 2 | 3 | 4) => (onEdit ? () => onEdit(s) : undefined);
  const changing = draft.operation && draft.operation !== "normal";
  const scopeNames =
    draft.scope.mode === "selected"
      ? [
          ...ctx.locations.filter((l) => draft.scope.locationIds.includes(l.id)).map((l) => l.name),
          ...ctx.phoneSystems.filter((p) => draft.scope.phoneSystemIds.includes(p.id)).map((p) => p.name),
        ]
      : [];
  const forward = draft.callOption === "forward" ? checkForwardingNumber(draft.forwardNumber) : null;

  return (
    <div className={`@container flex flex-col ${compact ? "gap-group" : "gap-section"}`}>
      <Section title="Dates" icon={<CalendarDays />} onEdit={edit(1)}>
        {compact && changing && draft.periods.length > 0 ? (
          <>
            <ul className="flex flex-col gap-2">
              {draft.periods.map((p) => (
                <PeriodRow key={p.id} period={p} timezone={ctx.timezone} />
              ))}
            </ul>
            <p className="-mt-2 text-sm text-fg-muted">Times are {timezoneLabel(ctx.timezone)} time</p>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-related">
              <p className="text-base font-medium">{datesAnswer(draft)}</p>
              {changing && <p className="text-sm text-fg-muted">Times are {timezoneLabel(ctx.timezone)} time</p>}
            </div>
            {changing && draft.periods.length > 0 && (
              <ul className="flex flex-col gap-group">
                {draft.periods.map((p) => (
                  <Period key={p.id} period={p} timezone={ctx.timezone} />
                ))}
              </ul>
            )}
          </>
        )}
        {changing && draft.customHours.trim() && <Typed label="Other hours">{draft.customHours}</Typed>}
        {scopeNames.length > 0 && (
          <Field label="Applies to">
            <div className="flex flex-wrap gap-related pt-related">
              {scopeNames.map((n) => (
                <Badge key={n} size="sm" variant="outline">
                  {n}
                </Badge>
              ))}
            </div>
          </Field>
        )}
      </Section>

      {changing && (draft.periods.length === 0 || draft.periods.some((p) => !p.calls)) && (
        <Section title={compact ? "Incoming calls" : "Default incoming calls"} icon={<PhoneIncoming />} onEdit={edit(2)}>
          <p className="text-base font-medium">{draft.callOption ? CALL_OPTION_LABELS[draft.callOption] : "Not answered yet"}</p>
          {forward?.ok && (
            <Field label="Forward to">
              <p>
                <span className="font-mono text-base font-medium tabular">{forward.display}</span> <span className="text-fg-muted">({forward.kind})</span>
              </p>
            </Field>
          )}
          {draft.callInstructions.trim() && <Typed label="Instructions">{draft.callInstructions}</Typed>}
          {draft.emergencyContact.trim() && (
            <Field label="Urgent contact">
              <p>{draft.emergencyContact}</p>
            </Field>
          )}
        </Section>
      )}

      {changing && draftNeedsRequestGreeting(draft) && (
        <Section title="What callers will hear" icon={<MessageSquareQuote />} onEdit={edit(3)}>
          {draft.greetingMode === "assist" ? (
            <p className="text-fg-secondary">TranTech will write the greeting for you and include it in our confirmation.</p>
          ) : draft.greetingMode === "audio" ? (
            draft.greetingAudio ? (
              <Field label={`${draft.greetingAudio.source === "recorded" ? "Recorded greeting" : "Uploaded audio greeting"}${draft.greetingAudio.durationMs !== null ? ` (${formatDuration(draft.greetingAudio.durationMs)})` : ""}`}>
                {audioSrc && <audio controls preload="metadata" src={audioSrc} className="mt-related w-full" aria-label="Audio greeting" />}
              </Field>
            ) : (
              <p className="text-fg-secondary">No audio greeting yet</p>
            )
          ) : draft.greetingText ? (
            <blockquote className="whitespace-pre-line border-l-2 border-accent pl-item text-base font-medium leading-relaxed text-fg">“{draft.greetingText}”</blockquote>
          ) : (
            <p className="text-fg-secondary">No greeting yet</p>
          )}
        </Section>
      )}

      {(draft.contactName || draft.contactEmail || draft.contactPhone || draft.notes) && (
        <Section title="Contact and notes" icon={<UserRound />} onEdit={edit(4)}>
          {(draft.contactName || draft.contactEmail || draft.contactPhone) && (
            <dl className="grid gap-item @sm:grid-cols-2 @2xl:grid-cols-3">
              {draft.contactName && (
                <div className="flex min-w-0 flex-col gap-related">
                  <dt className="text-sm text-fg-secondary">Name</dt>
                  <dd className="truncate">{draft.contactName}</dd>
                </div>
              )}
              {draft.contactEmail && (
                <div className="flex min-w-0 flex-col gap-related">
                  <dt className="text-sm text-fg-secondary">Email</dt>
                  <dd className="truncate">
                    <LinkButton href={`mailto:${draft.contactEmail}`} tone="black">
                      {draft.contactEmail}
                    </LinkButton>
                  </dd>
                </div>
              )}
              {draft.contactPhone && (
                <div className="flex min-w-0 flex-col gap-related">
                  <dt className="text-sm text-fg-secondary">Phone</dt>
                  <dd className="truncate">
                    <LinkButton href={`tel:${draft.contactPhone.replace(/[^\d+]/g, "")}`} tone="black">
                      {draft.contactPhone}
                    </LinkButton>
                  </dd>
                </div>
              )}
            </dl>
          )}
          {draft.notes.trim() && <Typed label="Notes">{draft.notes}</Typed>}
        </Section>
      )}
    </div>
  );
}
