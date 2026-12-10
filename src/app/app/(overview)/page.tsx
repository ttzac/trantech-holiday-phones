import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button-link";
import { LinkButton } from "@/components/ui/link-button";
import { can, requireStaff } from "@/lib/auth/staff";
import { emailConfigured } from "@/lib/env";
import { loadOverview, loadOverviewExtras, loadSchedule, type AttentionRow, type WorkRow } from "@/lib/staff/overview";
import { formatDate, formatInstant, localDate } from "@/lib/time";
import { CampaignTable, Schedule, ScheduleControls, Section, SummaryStrip, WorkQueue, type QueueRow } from "./parts";

export const metadata: Metadata = { title: "Overview" };

const QUEUE_SHOWN = 8;

const ACTION: Record<AttentionRow["reason"], { text: string; tone: QueueRow["actionTone"]; rank: number }> = {
  overdue: { text: "Set-up date has passed", tone: "danger", rank: 0 },
  approaching: { text: "Set up soon", tone: "warning", rank: 1 },
  new: { text: "Review new request", tone: "normal", rank: 2 },
  amended: { text: "Review amended request", tone: "normal", rank: 2 },
  clarification: { text: "Waiting on the customer", tone: "normal", rank: 3 },
};

function buttonFor(status: string): QueueRow["buttonLabel"] {
  if (status === "awaiting_review") return "Review request";
  if (["ready_to_configure", "assigned", "configuration_in_progress", "configured"].includes(status)) return "Continue setup";
  return "View details";
}

function toRow(r: WorkRow, reason: AttentionRow["reason"] | null): QueueRow & { rank: number } {
  const a = reason ? ACTION[reason] : { text: "Set up", tone: "normal" as const, rank: 4 };
  return {
    id: r.id,
    name: r.businessName,
    action: r.needsReverification ? `${a.text}, amended after setup` : a.text,
    actionTone: a.tone,
    buttonLabel: buttonFor(r.implementationStatus),
    closes: r.closureStartsAt ? localDate(r.closureStartsAt, r.timezone) : null,
    deadline: r.deadline,
    deadlineOverdue: r.deadlineState === "overdue",
    status: r.implementationStatus,
    assignedName: r.assignedName,
    rank: a.rank,
  };
}

/** One row per request (the most urgent reason wins), most urgent first, then by set-up date, then closure date. */
function buildQueue(attention: AttentionRow[], upcoming: WorkRow[]): (QueueRow & { rank: number })[] {
  const byId = new Map<string, QueueRow & { rank: number }>();
  for (const r of attention) {
    const row = toRow(r, r.reason);
    const cur = byId.get(r.id);
    if (!cur || row.rank < cur.rank) byId.set(r.id, row);
  }
  for (const r of upcoming) if (!byId.has(r.id)) byId.set(r.id, toRow(r, null));
  return [...byId.values()].sort(
    (a, b) =>
      a.rank - b.rank ||
      (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") ||
      (a.closes ?? "9999").localeCompare(b.closes ?? "9999") ||
      a.name.localeCompare(b.name),
  );
}

export default async function OverviewPage({ searchParams }: PageProps<"/app">) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const denied = sp.denied === "1";
  const from = typeof sp.from === "string" ? sp.from : undefined;
  const [data, schedule] = await Promise.all([loadOverview(staff), loadSchedule(staff, from)]);
  const extras = await loadOverviewExtras(staff, data.today);

  const mailOff = !emailConfigured() && extras.campaigns.length > 0;
  const queue = buildQueue(data.attention, data.upcoming);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-title text-fg">Overview</h1>
          <p className="tabular text-base text-fg-secondary">{formatDate(data.today)}</p>
        </div>
        {can(staff, "operate") && (
          <ButtonLink href="/app/campaigns/new" variant="neutral" size="md" leadingIcon={<Plus aria-hidden />} className="max-sm:min-h-11">
            New campaign
          </ButtonLink>
        )}
      </header>

      {(denied || extras.failedEmails > 0 || mailOff) && (
        <div className="-mt-2 flex flex-col gap-3">
          {denied && <Alert tone="warning" size="sm" title="You don't have permission for that page." />}
          {extras.failedEmails > 0 && (
            <Alert
              tone="error"
              title={`${extras.failedEmails} email${extras.failedEmails === 1 ? "" : "s"} failed to send recently`}
              actions={can(staff, "admin") ? <LinkButton href="/app/settings/email" size="sm">Review failed emails</LinkButton> : undefined}
            >
              {can(staff, "admin") ? undefined : "An administrator can review them in Settings, then Email."}
            </Alert>
          )}
          {mailOff && (
            <Alert tone="warning" title="Email isn't set up">
              Invitations and reminders aren&apos;t being emailed. Copy each customer&apos;s link from their campaign.
            </Alert>
          )}
        </div>
      )}

      <SummaryStrip awaitingReview={data.counts.awaitingReview} inProgress={data.counts.inProgress} campaigns={extras.campaigns.length} />

      <Section
        id="queue"
        title="Your work queue"
        count={queue.length || undefined}
        actions={
          <LinkButton href="/app/requests" tone="accent" className="max-lg:min-h-11">
            All requests
          </LinkButton>
        }
      >
        <WorkQueue rows={queue.slice(0, QUEUE_SHOWN)} total={queue.length} />
      </Section>

      {extras.restore.length > 0 && (
        <Section id="restore" title="Restore normal operation" count={extras.restore.length}>
          <ul className="divide-y divide-line-subtle overflow-hidden rounded-sm border border-line bg-surface">
            {extras.restore.map((t) => (
              <li key={t.id} className="relative flex min-h-12 items-center gap-3 px-4 py-2 transition-colors duration-150 hover:bg-subtle/70">
                <div className="min-w-0 flex-1">
                  <Link href={`/app/requests/${t.requestId}`} className="block truncate font-medium text-fg outline-none after:absolute after:inset-0 focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-accent)]">
                    {t.businessName}
                  </Link>
                  <p className="truncate text-base text-fg-secondary">{t.title}</p>
                </div>
                <span className="tabular shrink-0 text-base text-fg-secondary">
                  <span className="sr-only">Due </span>
                  {formatInstant(t.dueAt, "Australia/Brisbane", false)}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        id="schedule"
        title="Upcoming schedule"
        actions={
          <>
            <ScheduleControls from={schedule.from} to={schedule.to} today={schedule.today} />
            <LinkButton href="/app/calendar" tone="accent" className="ml-2 max-sm:hidden lg:min-h-0">
              Full calendar
            </LinkButton>
          </>
        }
      >
        <Schedule data={schedule} />
        <LinkButton href="/app/calendar" tone="accent" className="min-h-11 sm:hidden">
          Full calendar
        </LinkButton>
      </Section>

      <Section id="campaigns" title="Active campaigns" count={extras.campaigns.length || undefined} actions={<LinkButton href="/app/campaigns" tone="accent" className="max-lg:min-h-11">All campaigns</LinkButton>}>
        {extras.campaigns.length > 0 ? (
          <CampaignTable campaigns={extras.campaigns} />
        ) : (
          <p className="rounded-sm border border-line bg-surface px-4 py-6 text-base text-fg-secondary">
            No campaigns are running.{" "}
            {can(staff, "operate") && (
              <Link href="/app/campaigns/new" className="font-medium text-accent-text underline-offset-4 hover:underline">
                Start one
              </Link>
            )}
          </p>
        )}
      </Section>
    </div>
  );
}
