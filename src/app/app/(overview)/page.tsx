import { Check, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { can, requireStaff } from "@/lib/auth/staff";
import { emailConfigured } from "@/lib/env";
import { IMPLEMENTATION_STATUS } from "@/lib/labels";
import { loadOverview, loadOverviewExtras, type AttentionRow, type WorkRow } from "@/lib/staff/overview";
import { formatDate, formatInstant, formatShortDate } from "@/lib/time";
import { cx } from "@/utils/cx";

export const metadata: Metadata = { title: "Overview" };

const REASON: Record<AttentionRow["reason"], string> = {
  new: "New submission",
  amended: "Amended submission",
  clarification: "Waiting on customer",
  overdue: "Set-up deadline passed",
  approaching: "Set-up deadline close",
};

export default async function OverviewPage({ searchParams }: PageProps<"/app">) {
  const staff = await requireStaff();
  const denied = (await searchParams).denied === "1";
  const data = await loadOverview(staff);
  const extras = await loadOverviewExtras(staff, data.today);

  const mailOff = !emailConfigured() && extras.campaigns.length > 0;
  const alerts = denied || extras.failedEmails > 0 || mailOff;
  const empty = data.attention.length === 0 && data.upcoming.length === 0 && data.closures.length === 0 && !data.ownNext && extras.restore.length === 0;

  return (
    <>
      <PageHeader title="Overview" description={`${formatDate(data.today)}. What needs doing and what is coming up.`} />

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

      {empty && (
        <p className="mb-section flex items-center gap-2 text-base text-fg-secondary">
          <Check aria-hidden className="size-4 text-success-text" /> Nothing needs attention and no closures are coming up.
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-section xl:grid-cols-2 xl:gap-x-8">
        <div className="flex min-w-0 flex-col gap-section">
        {data.attention.length > 0 && (
          <Section title="Needs attention" count={data.attention.length} href="/app/requests">
            <List>
              {data.attention.map((r) => (
                <Row
                  key={r.id + r.reason}
                  href={`/app/requests/${r.id}`}
                  name={r.businessName}
                  meta={<span className={cx("font-medium", r.reason === "overdue" ? "text-error-text" : r.reason === "approaching" || r.reason === "clarification" ? "text-warning-text" : "text-fg-secondary")}>{REASON[r.reason]}</span>}
                  detail={attentionDetail(r)}
                  badge={<StatusBadge tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone}>{IMPLEMENTATION_STATUS[r.implementationStatus].label}</StatusBadge>}
                />
              ))}
            </List>
          </Section>
        )}

        {extras.restore.length > 0 && (
          <Section title="Restore normal operation">
            <List>
              {extras.restore.map((t) => (
                <Row key={t.id} href={`/app/requests/${t.requestId}`} name={t.businessName} meta={t.title} detail={`Due ${formatInstant(t.dueAt, "Australia/Brisbane")}`} />
              ))}
            </List>
          </Section>
        )}

        {data.upcoming.length > 0 && (
          <Section title="Upcoming work" href="/app/requests?view=upcoming" description={`Set up by is the closure start minus ${data.leadDays} day${data.leadDays === 1 ? "" : "s"}.`}>
            <div className="overflow-x-auto rounded-2xl border border-line-subtle bg-surface">
              <table className="w-full min-w-[40rem] text-left text-base">
                <thead className="border-b border-line-subtle text-sm text-fg-secondary">
                  <tr>
                    <th className="px-4 py-2 font-medium">Customer</th>
                    <th className="px-4 py-2 font-medium">Closure</th>
                    <th className="px-4 py-2 font-medium">Set up by</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Technician</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {data.upcoming.map((r) => (
                    <UpcomingRow key={r.id} r={r} />
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        )}

        </div>
        <div className="flex min-w-0 flex-col gap-section">
        {(data.closures.length > 0 || data.ownNext) && (
          <Section title="Upcoming closures" href="/app/calendar" linkLabel="Calendar">
            <List>
              {data.ownNext && (
                <Row href="/app/our-hours" name="TranTech" meta={<span className="font-medium text-fg-secondary">Our closure</span>} detail={`${data.ownNext.label}, ${range(data.ownNext.startDate, data.ownNext.endDate)}`} />
              )}
              {data.closures.map((c) => (
                <Row
                  key={c.id}
                  href={`/app/requests/${c.id}`}
                  name={c.businessName}
                  detail={range(c.startDate, c.endDate)}
                  badge={<StatusBadge tone={c.confirmed ? "success" : "warning"}>{c.confirmed ? "Confirmed" : "Needs review"}</StatusBadge>}
                />
              ))}
            </List>
          </Section>
        )}

        {extras.campaigns.length > 0 && (
          <Section title="Holiday campaigns" href="/app/campaigns">
            <List>
              {extras.campaigns.map((c) => (
                <Row
                  key={c.id}
                  href={`/app/campaigns/${c.id}`}
                  name={c.name}
                  detail={
                    <>
                      {c.responded} of {c.total} responded, {c.done} done
                      {c.responseDeadline && (c.overdue ? <span className="text-warning-text">, reply-by date passed</span> : `, reply by ${formatShortDate(c.responseDeadline)}`)}
                    </>
                  }
                />
              ))}
            </List>
          </Section>
        )}
        </div>
      </div>
    </>
  );
}

const range = (a: string, b: string) => (a === b ? formatShortDate(a) : `${formatShortDate(a)} to ${formatShortDate(b)}`);

function attentionDetail(r: WorkRow): ReactNode {
  const bits: string[] = [];
  if (r.closureStartsAt) bits.push(`Closure starts ${formatInstant(r.closureStartsAt, r.timezone, false)}`);
  if (r.deadline && (r.deadlineState === "overdue" || r.deadlineState === "approaching")) bits.push(`set up by ${formatShortDate(r.deadline)}`);
  if (r.needsReverification) bits.push("amended after setup");
  return bits.length ? bits.join(", ") : r.reference;
}

function UpcomingRow({ r }: { r: WorkRow }) {
  return (
    <tr className="relative transition-colors hover:bg-subtle">
      <td className="px-4 py-2.5">
        <Link href={`/app/requests/${r.id}`} className="font-medium text-fg outline-none after:absolute after:inset-0 focus-visible:underline focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-accent)]">
          {r.businessName}
        </Link>
      </td>
      <td className="tabular px-4 py-2.5 text-fg-secondary">{r.closureStartsAt ? formatInstant(r.closureStartsAt, r.timezone, false) : "Not set"}</td>
      <td className={cx("tabular px-4 py-2.5", r.deadlineState === "overdue" ? "font-medium text-error-text" : r.deadlineState === "approaching" ? "font-medium text-warning-text" : "text-fg-secondary")}>
        {r.deadline ? (
          <span className="inline-flex items-center gap-1.5">
            <Wrench aria-hidden className="size-3.5" />
            {formatShortDate(r.deadline)}
            {r.deadlineState === "overdue" && " (passed)"}
          </span>
        ) : (
          "Not set"
        )}
      </td>
      <td className="px-4 py-2.5">
        <StatusBadge tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone}>{IMPLEMENTATION_STATUS[r.implementationStatus].label}</StatusBadge>
      </td>
      <td className="px-4 py-2.5 text-fg-secondary">{r.assignedName ?? "Unassigned"}</td>
    </tr>
  );
}

function Section({ title, description, count, href, linkLabel = "See all", children }: { title: string; description?: string; count?: number; href?: string; linkLabel?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-item">
      <div className="flex items-end justify-between gap-item px-1">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-fg">
            {title}
            {count !== undefined && <span className="tabular ml-2 text-base font-normal text-fg-muted">{count}</span>}
          </h2>
          {description && <p className="mt-related text-sm text-fg-secondary">{description}</p>}
        </div>
        {href && (
          <LinkButton href={href} tone="accent" className="shrink-0">
            {linkLabel}
          </LinkButton>
        )}
      </div>
      {children}
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line-subtle rounded-2xl border border-line-subtle bg-surface">{children}</ul>;
}

/** One compact row; the whole row is the link. */
function Row({ href, name, meta, detail, badge }: { href: string; name: string; meta?: ReactNode; detail?: ReactNode; badge?: ReactNode }) {
  return (
    <li className="relative flex items-center gap-item px-4 py-2.5 transition-colors hover:bg-subtle">
      <div className="min-w-0 flex-1">
        <Link href={href} className="block truncate font-medium text-fg outline-none after:absolute after:inset-0 focus-visible:underline focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-accent)]">
          {name}
        </Link>
        <p className="truncate text-sm text-fg-muted">
          {meta}
          {meta && detail ? " · " : null}
          {detail}
        </p>
      </div>
      {badge && <div className="shrink-0">{badge}</div>}
    </li>
  );
}
