import { RotateCcw, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { can, requireStaff } from "@/lib/auth/staff";
import { emailConfigured } from "@/lib/env";
import { loadOverview, loadOverviewExtras } from "@/lib/staff/overview";
import { formatDate, formatInstant } from "@/lib/time";
import { ClosureTimeline, Hero, NeedsYou, Section, SetUpQueue } from "./parts";

export const metadata: Metadata = { title: "Overview" };

const ATTENTION_SHOWN = 5;
const SETUP_SHOWN = 5;

export default async function OverviewPage({ searchParams }: PageProps<"/app">) {
  const staff = await requireStaff();
  const denied = (await searchParams).denied === "1";
  const data = await loadOverview(staff);
  const extras = await loadOverviewExtras(staff, data.today);

  const mailOff = !emailConfigured() && extras.campaigns.length > 0;
  const alerts = denied || extras.failedEmails > 0 || mailOff;
  const hasLeft = data.attention.length > 0 || extras.restore.length > 0 || data.upcoming.length > 0;

  return (
    <>
      <PageHeader title="Overview" description={`${formatDate(data.today)}.`} />

      {alerts && (
        <div className="-mt-group mb-section flex flex-col gap-item">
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

      <div className="flex flex-col gap-section">
        <Hero attention={data.attention.length} campaigns={extras.campaigns} />

        <div className={hasLeft ? "grid grid-cols-1 items-start gap-section xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:gap-x-8" : ""}>
          {hasLeft && (
            <div className="flex min-w-0 flex-col gap-section">
              {data.attention.length > 0 && (
                <Section title="Needs you" count={data.attention.length} href="/app/requests">
                  <NeedsYou rows={data.attention.slice(0, ATTENTION_SHOWN)} total={data.attention.length} />
                </Section>
              )}

              {extras.restore.length > 0 && (
                <Section title="Restore normal operation" icon={<RotateCcw aria-hidden />}>
                  <ul className="divide-y divide-line-subtle">
                    {extras.restore.map((t) => (
                      <li key={t.id} className="relative flex items-center gap-item py-3 transition-colors hover:bg-subtle/60">
                        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-subtle text-fg-secondary">
                          <RotateCcw aria-hidden className="size-4.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link href={`/app/requests/${t.requestId}`} className="block truncate font-medium text-fg outline-none after:absolute after:inset-0 focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-accent)]">
                            {t.businessName}
                          </Link>
                          <p className="truncate text-sm text-fg-muted">{t.title}</p>
                        </div>
                        <span className="tabular shrink-0 text-sm text-fg-secondary">{formatInstant(t.dueAt, "Australia/Brisbane", false)}</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {data.upcoming.length > 0 && (
                <Section title="Set up by" icon={<Wrench aria-hidden />} href="/app/requests?view=upcoming">
                  <SetUpQueue rows={data.upcoming.slice(0, SETUP_SHOWN)} />
                </Section>
              )}
            </div>
          )}

          <Section title="Next six weeks" href="/app/calendar" linkLabel="Calendar">
            <div className="overflow-hidden rounded-xl border border-line-subtle bg-surface">
              <ClosureTimeline today={data.today} closures={data.closures} ownNext={data.ownNext} work={data.upcoming.concat(data.attention)} />
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}
