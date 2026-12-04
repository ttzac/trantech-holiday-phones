import type { Metadata } from "next";
import Link from "next/link";
import { Download, Search, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Counter } from "@/components/ui/counter";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { TableContainer } from "@/components/ui/table";
import { requireStaff } from "@/lib/auth/staff";
import { IMPLEMENTATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { listRequests, REQUEST_VIEWS, type RequestView } from "@/lib/staff/requests";
import { formatInstant } from "@/lib/time";
import { cx } from "@/utils/cx";

export const metadata: Metadata = { title: "Requests" };

const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]";
const td = "border-b border-line-subtle px-3 py-3 text-fg";

export default async function RequestsPage({ searchParams }: PageProps<"/app/requests">) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const view = (typeof sp.view === "string" && sp.view in REQUEST_VIEWS ? sp.view : "all") as RequestView;
  const q = typeof sp.q === "string" ? sp.q : "";
  const campaignId = typeof sp.campaign === "string" && /^[0-9a-f-]{36}$/.test(sp.campaign) ? sp.campaign : undefined;
  const page = Number(sp.page) || 1;
  const { rows, hasMore, counts } = await listRequests(staff, { view, q, campaignId, page });
  const href = (patch: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const merged = { view, q, campaign: campaignId, page: undefined as number | undefined, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && !(k === "view" && v === "all")) params.set(k, String(v));
    const s = params.toString();
    return `/app/requests${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Requests"
        description="Every client response, from first submission to verified setup."
        actions={
          <ButtonLink href={`/api/export/requests${campaignId ? `?campaign=${campaignId}` : ""}`} size="sm" leadingIcon={<Download aria-hidden />}>
            Export CSV
          </ButtonLink>
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <nav aria-label="Views" className="flex gap-6 overflow-x-auto border-b border-line lg:min-w-0 lg:flex-1">
          {(Object.keys(REQUEST_VIEWS) as RequestView[]).map((v) => (
            <Link
              key={v}
              href={href({ view: v })}
              aria-current={v === view ? "page" : undefined}
              className={cx("relative -mb-px flex h-10 shrink-0 items-center gap-2 border-b-2 text-base font-medium outline-none focus-visible:shadow-focus", v === view ? "border-fg text-fg" : "border-transparent text-fg-secondary hover:text-fg")}
            >
              {REQUEST_VIEWS[v].label}
              {counts[v] ? <Counter tone={v === view ? "accent" : "muted"}>{counts[v]}</Counter> : null}
            </Link>
          ))}
        </nav>
        <form className="lg:w-72" action="/app/requests">
          {view !== "all" && <input type="hidden" name="view" value={view} />}
          {campaignId && <input type="hidden" name="campaign" value={campaignId} />}
          <Input aria-label="Search requests" name="q" defaultValue={q} placeholder="Business, reference or Maxo ID" icon={<Search aria-hidden />} />
        </form>
      </div>

      <Panel flush>
        {rows.length === 0 ? (
          <EmptyState
            title={q ? "No requests match that search" : "Nothing here right now"}
            description={view === "review" ? "New submissions will appear here for review." : q ? "Try a business name or a TT- reference." : "Requests appear once clients open their invitation."}
          />
        ) : (
          <TableContainer>
            <table className="w-full min-w-[880px] border-separate border-spacing-0 text-base">
              <thead className="bg-subtle">
                <tr>
                  <th className={th}>Client</th>
                  <th className={th}>Reference</th>
                  <th className={th}>Client response</th>
                  <th className={th}>Setup</th>
                  <th className={th}>Closure starts</th>
                  <th className={th}>Assigned</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="relative hover:bg-subtle [&:last-child>td]:border-0">
                    <td className={td}>
                      <LinkButton href={`/app/requests/${r.id}`} tone="black" className="after:absolute after:inset-0">
                        {r.businessName}
                      </LinkButton>
                      <div className="text-sm text-fg-muted">{r.campaignName}</div>
                    </td>
                    <td className={cx(td, "tabular font-mono text-sm text-fg-secondary")}>{r.reference}</td>
                    <td className={td}>
                      <StatusBadge tone={RESPONSE_STATUS[r.responseStatus]?.tone ?? "neutral"}>{RESPONSE_STATUS[r.responseStatus]?.label ?? r.responseStatus}</StatusBadge>
                      {r.operation === "normal" && <div className="mt-1 text-sm text-fg-muted">Open as normal</div>}
                    </td>
                    <td className={td}>
                      <StatusBadge tone={IMPLEMENTATION_STATUS[r.implementationStatus]?.tone ?? "neutral"}>{IMPLEMENTATION_STATUS[r.implementationStatus]?.label}</StatusBadge>
                      {(r.needsReverification || r.riskFlags.length > 0) && (
                        <div className="mt-1">
                          <Badge tone="warning" size="sm" icon={<TriangleAlert aria-hidden />}>
                            {r.needsReverification ? "Amended after setup" : "Call forwarding — verify"}
                          </Badge>
                        </div>
                      )}
                    </td>
                    <td className={cx(td, "tabular text-fg-secondary")}>{r.closureStartsAt ? formatInstant(r.closureStartsAt, r.timezone) : <span className="text-fg-muted">—</span>}</td>
                    <td className={cx(td, "text-fg-secondary")}>{r.assignedName ?? <span className="text-fg-muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableContainer>
        )}
      </Panel>
      {(page > 1 || hasMore) && (
        <div className="mt-4 flex justify-end gap-2">
          {page > 1 && (
            <ButtonLink href={href({ page: page - 1 })} size="sm">
              Previous
            </ButtonLink>
          )}
          {hasMore && (
            <ButtonLink href={href({ page: page + 1 })} size="sm">
              Next
            </ButtonLink>
          )}
        </div>
      )}
    </>
  );
}
