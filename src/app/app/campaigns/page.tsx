import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { cx, Empty, LinkButton, PageHeader, Status } from "@/components/ui";
import { can, requireStaff } from "@/lib/auth/staff";
import { CAMPAIGN_KIND, CAMPAIGN_STATUS } from "@/lib/labels";
import { listCampaigns } from "@/lib/staff/campaigns";
import { formatShortDate } from "@/lib/time";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage({ searchParams }: PageProps<"/app/campaigns">) {
  const staff = await requireStaff();
  const archived = (await searchParams).archived === "1";
  const campaigns = await listCampaigns(staff, { archived });
  return (
    <>
      <PageHeader
        title="Campaigns"
        description="One campaign per holiday period. Each client gets a personal link and is tracked through to completion."
        actions={
          can(staff, "operate") && (
            <LinkButton href="/app/campaigns/new" variant="primary">
              <Plus size={16} aria-hidden /> New campaign
            </LinkButton>
          )
        }
      />
      <nav className="mb-4 flex gap-1 text-[13px]" aria-label="Campaign filter">
        {[
          { label: "Current", href: "/app/campaigns", on: !archived },
          { label: "Archived", href: "/app/campaigns?archived=1", on: archived },
        ].map((t) => (
          <Link key={t.label} href={t.href} aria-current={t.on ? "page" : undefined} className={cx("h-8 rounded-[var(--radius-control)] px-3 leading-8", t.on ? "bg-surface font-medium text-ink shadow-[var(--shadow-hairline)] ring-1 ring-line" : "text-muted hover:bg-sunken")}>
            {t.label}
          </Link>
        ))}
      </nav>
      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--shadow-hairline)]">
        {campaigns.length === 0 ? (
          <Empty title={archived ? "No archived campaigns" : "No campaigns yet"} action={!archived && can(staff, "operate") ? <LinkButton href="/app/campaigns/new" variant="primary">Create the first campaign</LinkButton> : undefined}>
            {archived ? "Closed campaigns you archive appear here." : "Create a campaign for the next holiday period, add clients, and launch it to send their personal links."}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[12px] text-muted">
                  <th className="px-4 py-2.5 font-medium">Campaign</th>
                  <th className="px-4 py-2.5 font-medium">Period</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Clients</th>
                  <th className="px-4 py-2.5 text-right font-medium">Responded</th>
                  <th className="px-4 py-2.5 text-right font-medium">To review</th>
                  <th className="px-4 py-2.5 text-right font-medium">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {campaigns.map((c) => (
                  <tr key={c.id} className="group relative h-12 hover:bg-[#fafbfd]">
                    <td className="px-4 py-2">
                      <Link href={`/app/campaigns/${c.id}`} className="font-medium text-ink after:absolute after:inset-0">
                        {c.name}
                      </Link>
                      <div className="text-[12px] text-muted">{CAMPAIGN_KIND[c.kind]}</div>
                    </td>
                    <td className="tabular px-4 py-2 text-ink-2">
                      {formatShortDate(c.periodStart)} – {formatShortDate(c.periodEnd)}
                    </td>
                    <td className="px-4 py-2">
                      <Status tone={CAMPAIGN_STATUS[c.status].tone}>{CAMPAIGN_STATUS[c.status].label}</Status>
                    </td>
                    <td className="tabular px-4 py-2 text-right">{c.participants}</td>
                    <td className="tabular px-4 py-2 text-right">{c.responded}</td>
                    <td className="tabular px-4 py-2 text-right">{c.awaitingReview || <span className="text-subtle">0</span>}</td>
                    <td className="tabular px-4 py-2 text-right">{c.completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
