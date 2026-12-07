import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarRange, Megaphone, CheckCircle2, Clock, Inbox, Plus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { ProgressBar } from "@/components/ui/progress-bar";
import { StatusBadge } from "@/components/ui/status-badge";
import { can, requireStaff } from "@/lib/auth/staff";
import { CAMPAIGN_KIND, CAMPAIGN_STATUS } from "@/lib/labels";
import { listCampaigns } from "@/lib/staff/campaigns";
import { formatShortDate } from "@/lib/time";
import { cx } from "@/utils/cx";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage({ searchParams }: PageProps<"/app/campaigns">) {
  const staff = await requireStaff();
  const query = await searchParams;
  const archived = query.archived === "1";
  const deleted = query.deleted === "1";
  const campaigns = await listCampaigns(staff, { archived });
  return (
    <>
      <PageHeader
        icon={<Megaphone aria-hidden />}
        meta={
          campaigns.length > 0 && (
            <>
              <Badge tone="neutral">{campaigns.length} {archived ? "archived" : campaigns.length === 1 ? "campaign" : "campaigns"}</Badge>
              {campaigns.some((c) => c.awaitingReview > 0) && (
                <Badge tone="warning"><Inbox className="size-3.5" aria-hidden />{campaigns.reduce((n, c) => n + c.awaitingReview, 0)} to review</Badge>
              )}
            </>
          )
        }
        title="Campaigns"
        description="One campaign per holiday period. Each client gets a personal link and is tracked through to completion."
        actions={
          can(staff, "operate") && (
            <ButtonLink href="/app/campaigns/new" variant="primary" size="lg" leadingIcon={<Plus aria-hidden />}>
              New campaign
            </ButtonLink>
          )
        }
      />
      <nav className="mb-6 flex gap-6 border-b border-line" aria-label="Campaign filter">
        {[
          { label: "Current", href: "/app/campaigns", on: !archived },
          { label: "Archived", href: "/app/campaigns?archived=1", on: archived },
        ].map((t) => (
          <Link
            key={t.label}
            href={t.href}
            aria-current={t.on ? "page" : undefined}
            className={cx("relative -mb-px flex h-10 items-center gap-2 border-b-2 text-base font-medium", t.on ? "border-fg text-fg" : "border-transparent text-fg-secondary hover:text-fg")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {deleted && <Alert tone="success" className="mb-6" title="Campaign deleted" />}
      {campaigns.length === 0 ? (
        <Panel flush>
          <EmptyState
            title={archived ? "No archived campaigns" : "No campaigns yet"}
            description={archived ? "Closed campaigns you archive appear here." : "Create a campaign for the next holiday period, add clients, and launch it to send their personal links."}
            actions={!archived && can(staff, "operate") ? <ButtonLink href="/app/campaigns/new" variant="primary">Create the first campaign</ButtonLink> : undefined}
          />
        </Panel>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {campaigns.map((c) => {
            const st = CAMPAIGN_STATUS[c.status];
            return (
              <li key={c.id}>
                <Link
                  href={`/app/campaigns/${c.id}`}
                  className="group flex h-full flex-col gap-5 rounded-lg border border-line bg-surface p-6 shadow-card outline-none transition-[box-shadow,border-color] hover:border-line-strong focus-visible:shadow-focus"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="truncate text-xl font-semibold text-fg">{c.name}</h2>
                      <p className="mt-1 flex items-center gap-2 text-base text-fg-secondary">
                        <CalendarRange className="size-4 shrink-0 text-fg-muted" aria-hidden />
                        <span className="tabular">{formatShortDate(c.periodStart)} – {formatShortDate(c.periodEnd)}</span>
                        <span className="text-fg-muted">·</span>
                        <span className="truncate">{CAMPAIGN_KIND[c.kind]}</span>
                      </p>
                    </div>
                    <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                  </div>

                  <div>
                    <div className="mb-2 flex items-baseline justify-between gap-3 text-base">
                      <span className="text-fg-secondary">Replies received</span>
                      <span className="tabular">
                        <span className="font-semibold text-fg">{c.responded}</span>
                        <span className="text-fg-muted"> of {c.participants} {c.participants === 1 ? "client" : "clients"}</span>
                      </span>
                    </div>
                    <ProgressBar value={c.responded} max={Math.max(c.participants, 1)} label="Replies received" tone="accent" />
                  </div>

                  <div className="mt-auto flex flex-wrap items-center gap-2">
                    {c.awaitingReview > 0 && (
                      <Badge tone="warning"><Inbox className="size-3.5" aria-hidden />{c.awaitingReview} to review</Badge>
                    )}
                    <Badge tone="success"><CheckCircle2 className="size-3.5" aria-hidden />{c.completed} done</Badge>
                    {c.responseDeadline && (
                      <span className="flex items-center gap-1.5 text-sm text-fg-muted">
                        <Clock className="size-3.5" aria-hidden />
                        Reply by {formatShortDate(c.responseDeadline)}
                      </span>
                    )}
                    <ArrowRight className="ml-auto size-4 text-fg-muted transition-transform group-hover:translate-x-0.5 group-hover:text-fg" aria-hidden />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
