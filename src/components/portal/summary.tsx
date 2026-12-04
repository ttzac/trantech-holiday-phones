import type { ReactNode } from "react";
import { ArrowRight, CalendarDays, Clock, MessageSquareQuote, PhoneIncoming, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/link-button";
import { periodDays } from "@/lib/portal/presets";
import { CALL_OPTION_LABELS, needsGreeting, type Draft, type Period } from "@/lib/portal/schema";
import { checkForwardingNumber } from "@/lib/phone";
import { formatDuration } from "@/lib/portal/audio";
import { formatDate, formatShortDate, formatTime, timezoneLabel } from "@/lib/time";

type Ctx = {
  timezone: string;
  locations: { id: string; name: string }[];
  phoneSystems: { id: string; name: string; phoneNumbers: string[] }[];
};

const OPERATION_LABEL: Record<string, string> = {
  normal: "Operating as normal — no phone changes needed",
  closed: "Closed",
  reduced: "Open with reduced hours",
  custom: "A mix of closures and reduced hours",
};

function Section({ title, icon, onEdit, children }: { title: string; icon: ReactNode; onEdit?: () => void; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0 @xl:flex-row @xl:gap-6">
      <div className="flex items-center justify-between gap-3 @xl:w-44 @xl:shrink-0 @xl:flex-col @xl:items-start @xl:justify-start">
        <div className="flex items-center gap-2.5">
          <IconTile tone="neutral">{icon}</IconTile>
          <h3 className="text-base font-medium text-fg">{title}</h3>
        </div>
        {onEdit && (
          <LinkButton size="sm" onPress={onEdit} className="@xl:ml-10.5">
            Edit<span className="sr-only"> {title.toLowerCase()}</span>
          </LinkButton>
        )}
      </div>
      <div className="min-w-0 flex-1 text-base text-fg">{children}</div>
    </section>
  );
}

/** A small muted caption above a value. */
function Caption({ children }: { children: ReactNode }) {
  return <p className="text-sm text-fg-muted">{children}</p>;
}

/** Free text the client typed, set apart so it isn't mistaken for a label. */
function Typed({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <Caption>{label}</Caption>
      <p className="mt-1 whitespace-pre-line rounded-sm bg-subtle px-3 py-2 text-fg">{children}</p>
    </div>
  );
}

function Moment({ caption, date, time }: { caption: string; date: string; time: string }) {
  return (
    <div className="min-w-0">
      <Caption>{caption}</Caption>
      <p className="mt-0.5 text-lg font-medium text-fg">{formatDate(date, { year: false })}</p>
      <p className="text-fg-secondary">{time === "00:00" ? "Start of the day" : formatTime(time)}</p>
    </div>
  );
}

function PeriodCard({ period: p, timezone }: { period: Period; timezone: string }) {
  const reduced = p.kind === "reduced_hours";
  const days = reduced ? null : periodDays(p, timezone);
  const title = p.label || (reduced ? "Reduced hours" : "Closure");
  const datesSet = p.startDate && p.endDate;

  return (
    <li className="rounded-md border border-line-subtle bg-subtle p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="font-medium text-fg">{title}</span>
        <Badge size="sm" tone={reduced ? "info" : "neutral"}>
          {reduced ? "Reduced hours" : "Closed"}
        </Badge>
        {days !== null && days >= 1 && (
          <span className="ml-auto text-sm text-fg-muted tabular">
            {days} {days === 1 ? "day" : "days"}
          </span>
        )}
      </div>

      {!datesSet ? (
        <p className="text-fg-secondary">Dates not set yet</p>
      ) : reduced ? (
        <div className="grid gap-3 @md:grid-cols-2">
          <div>
            <Caption>Dates</Caption>
            <p className="mt-0.5 text-lg font-medium text-fg">
              {p.startDate === p.endDate ? formatDate(p.startDate, { year: false }) : `${formatShortDate(p.startDate)} – ${formatShortDate(p.endDate)}`}
            </p>
          </div>
          <div>
            <Caption>Open each day</Caption>
            <p className="mt-0.5 text-lg font-medium text-fg">{p.dailyOpen && p.dailyClose ? `${formatTime(p.dailyOpen)} – ${formatTime(p.dailyClose)}` : "Hours not set"}</p>
            {p.dailyOpen && p.dailyClose && <p className="text-fg-secondary">Holiday greeting outside these hours</p>}
          </div>
        </div>
      ) : p.startTime && p.endTime ? (
        <div className="grid gap-3 @md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @md:items-center">
          <Moment caption="Closes" date={p.startDate} time={p.startTime} />
          <ArrowRight className="hidden size-4 text-fg-disabled @md:block" aria-hidden />
          <Moment caption="Reopens" date={p.endDate} time={p.endTime} />
        </div>
      ) : (
        <p className="text-lg font-medium text-fg">
          {formatShortDate(p.startDate)} – {formatShortDate(p.endDate)}
        </p>
      )}
    </li>
  );
}

/** The exact arrangement a client is asking for. Used on review, confirmation, status and staff request screens. */
export function RequestSummary({ draft, ctx, onEdit, audioSrc }: { draft: Draft; ctx: Ctx; onEdit?: (step: 1 | 2 | 3 | 4) => void; audioSrc?: string }) {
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
    <div className="@container divide-y divide-line-subtle">
      <Section title="Opening hours" icon={<CalendarDays aria-hidden />} onEdit={edit(1)}>
        <p className="text-lg font-medium">{draft.operation ? OPERATION_LABEL[draft.operation] : "Not answered yet"}</p>
        {changing && draft.periods.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {draft.periods.map((p) => (
              <PeriodCard key={p.id} period={p} timezone={ctx.timezone} />
            ))}
          </ul>
        )}
        {changing && draft.customHours.trim() && <Typed label="Other hours">{draft.customHours}</Typed>}
        {scopeNames.length > 0 && (
          <div className="mt-3">
            <Caption>Applies to</Caption>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {scopeNames.map((n) => (
                <Badge key={n} size="sm" variant="outline">
                  {n}
                </Badge>
              ))}
            </div>
          </div>
        )}
        {changing && (
          <p className="mt-3 flex items-center gap-1.5 text-sm text-fg-muted">
            <Clock className="size-3.5" aria-hidden /> Times are {timezoneLabel(ctx.timezone)} time
          </p>
        )}
      </Section>

      {changing && (
        <Section title="Incoming calls" icon={<PhoneIncoming aria-hidden />} onEdit={edit(2)}>
          <p className="text-lg font-medium">{draft.callOption ? CALL_OPTION_LABELS[draft.callOption] : "Not answered yet"}</p>
          {forward?.ok && (
            <div className="mt-3">
              <Caption>Forward to</Caption>
              <p className="mt-0.5">
                <span className="font-mono text-lg font-medium tabular">{forward.display}</span> <span className="text-fg-muted">({forward.kind})</span>
              </p>
            </div>
          )}
          {draft.callInstructions.trim() && <Typed label="Instructions">{draft.callInstructions}</Typed>}
          {draft.emergencyContact.trim() && (
            <div className="mt-3">
              <Caption>Urgent contact</Caption>
              <p className="mt-0.5">{draft.emergencyContact}</p>
            </div>
          )}
        </Section>
      )}

      {changing && needsGreeting(draft.callOption ?? undefined) && (
        <Section title="What callers will hear" icon={<MessageSquareQuote aria-hidden />} onEdit={edit(3)}>
          {draft.greetingMode === "assist" ? (
            <p className="text-fg-secondary">TranTech will write the greeting for you and include it in our confirmation.</p>
          ) : draft.greetingMode === "audio" ? (
            draft.greetingAudio ? (
              <div className="flex flex-col gap-2">
                <p className="text-fg-secondary">
                  {draft.greetingAudio.source === "recorded" ? "Recorded greeting" : "Uploaded audio greeting"}
                  {draft.greetingAudio.durationMs !== null ? ` (${formatDuration(draft.greetingAudio.durationMs)})` : ""}
                </p>
                {audioSrc && <audio controls preload="metadata" src={audioSrc} className="w-full" aria-label="Audio greeting" />}
              </div>
            ) : (
              <p className="text-fg-secondary">No audio greeting yet</p>
            )
          ) : draft.greetingText ? (
            <blockquote className="whitespace-pre-line rounded-r-sm border-l-2 border-accent bg-accent-soft px-4 py-3 text-lg leading-relaxed text-fg">“{draft.greetingText}”</blockquote>
          ) : (
            <p className="text-fg-secondary">No greeting yet</p>
          )}
        </Section>
      )}

      {(draft.contactName || draft.contactEmail || draft.contactPhone || draft.notes) && (
        <Section title="Contact and notes" icon={<UserRound aria-hidden />} onEdit={edit(4)}>
          <dl className="grid gap-3 @sm:grid-cols-2 @2xl:grid-cols-3">
            {draft.contactName && (
              <div className="min-w-0">
                <dt className="text-sm text-fg-muted">Name</dt>
                <dd className="mt-0.5 truncate">{draft.contactName}</dd>
              </div>
            )}
            {draft.contactEmail && (
              <div className="min-w-0">
                <dt className="text-sm text-fg-muted">Email</dt>
                <dd className="mt-0.5 truncate">
                  <LinkButton href={`mailto:${draft.contactEmail}`} tone="black">
                    {draft.contactEmail}
                  </LinkButton>
                </dd>
              </div>
            )}
            {draft.contactPhone && (
              <div className="min-w-0">
                <dt className="text-sm text-fg-muted">Phone</dt>
                <dd className="mt-0.5 truncate">
                  <LinkButton href={`tel:${draft.contactPhone.replace(/[^\d+]/g, "")}`} tone="black">
                    {draft.contactPhone}
                  </LinkButton>
                </dd>
              </div>
            )}
          </dl>
          {draft.notes.trim() && <Typed label="Notes">{draft.notes}</Typed>}
        </Section>
      )}
    </div>
  );
}
