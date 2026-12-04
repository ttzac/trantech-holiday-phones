import type { Metadata } from "next";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { IMPLEMENTATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { formatInstant } from "@/lib/time";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage() {
  const staff = await requireStaff();
  const items = await asStaff(staff, (tx) => tx<{ id: number; requestId: string; reference: string; businessName: string; track: string; toStatus: string; actorType: string; actorName: string | null; reason: string | null; createdAt: Date }[]>`
    select h.id, r.id as request_id, r.reference, cl.business_name, h.track, h.to_status, h.actor_type, sp.full_name as actor_name, h.reason, h.created_at
      from app.status_history h join app.requests r on r.id = h.request_id join app.clients cl on cl.id = r.client_id
      left join app.staff_profiles sp on sp.id = h.actor_id
     order by h.created_at desc limit 200`);
  return (
    <>
      <PageHeader
        title="Activity"
        description="Every status change across all requests, newest first."
        actions={
          can(staff, "admin") && (
            <LinkButton href="/app/settings/audit" size="sm">
              Full audit log
            </LinkButton>
          )
        }
      />
      <Panel flush>
        {items.length === 0 ? (
          <EmptyState title="No activity yet" description="Status changes appear here as clients submit and staff work through requests." />
        ) : (
          <ol className="divide-y divide-line-subtle">
            {items.map((i) => (
              <li key={i.id} className="grid gap-1 px-5 py-3 text-base transition-colors hover:bg-subtle sm:grid-cols-[170px_1fr]">
                <span className="tabular text-fg-muted">{formatInstant(i.createdAt, "Australia/Brisbane")}</span>
                <span>
                  <LinkButton href={`/app/requests/${i.requestId}`} tone="black">
                    {i.businessName}
                  </LinkButton>
                  <span className="text-fg-muted"> · {i.reference} · </span>
                  <span className="text-fg-secondary">{i.track === "response" ? RESPONSE_STATUS[i.toStatus]?.label : IMPLEMENTATION_STATUS[i.toStatus]?.label}</span>
                  <span className="text-fg-muted"> by {i.actorType === "staff" ? i.actorName : i.actorType === "client" ? "client" : "system"}</span>
                  {i.reason && <span className="block text-fg-muted">{i.reason}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </>
  );
}
