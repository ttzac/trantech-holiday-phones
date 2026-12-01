import type { Metadata } from "next";
import Link from "next/link";
import { Download, TriangleAlert } from "lucide-react";
import { buttonClass, cx, Empty, PageHeader, Status } from "@/components/ui";
import { requireStaff } from "@/lib/auth/staff";
import { IMPLEMENTATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { listRequests, REQUEST_VIEWS, type RequestView } from "@/lib/staff/requests";
import { formatInstant } from "@/lib/time";

export const metadata: Metadata = { title: "Requests" };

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
          <a href={`/api/export/requests${campaignId ? `?campaign=${campaignId}` : ""}`} className={buttonClass("secondary", "sm")}>
            <Download size={14} aria-hidden /> Export CSV
          </a>
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Views" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
          {(Object.keys(REQUEST_VIEWS) as RequestView[]).map((v) => (
            <Link key={v} href={href({ view: v })} aria-current={v === view ? "page" : undefined} className={cx("flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[13px] transition-colors", v === view ? "bg-surface font-medium text-ink shadow-[var(--shadow-hairline)] ring-1 ring-line" : "text-muted hover:bg-sunken hover:text-ink")}>
              {REQUEST_VIEWS[v].label}
              {counts[v] ? <span className="tabular text-subtle">{counts[v]}</span> : null}
            </Link>
          ))}
        </nav>
        <form className="flex gap-2" action="/app/requests">
          {view !== "all" && <input type="hidden" name="view" value={view} />}
          {campaignId && <input type="hidden" name="campaign" value={campaignId} />}
          <label htmlFor="q" className="sr-only">
            Search requests
          </label>
          <input id="q" name="q" defaultValue={q} placeholder="Business, reference or Maxo ID" className="control h-8 min-h-8 w-full py-1 text-[13px] lg:w-64" />
        </form>
      </div>

      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--shadow-hairline)]">
        {rows.length === 0 ? (
          <Empty title={q ? "No requests match that search" : "Nothing here right now"}>{view === "review" ? "New submissions will appear here for review." : q ? "Try a business name or a TT- reference." : "Requests appear once clients open their invitation."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[12px] text-muted">
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 font-medium">Reference</th>
                  <th className="px-4 py-2.5 font-medium">Client response</th>
                  <th className="px-4 py-2.5 font-medium">Setup</th>
                  <th className="px-4 py-2.5 font-medium">Closure starts</th>
                  <th className="px-4 py-2.5 font-medium">Assigned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className="group relative h-12 transition-colors hover:bg-[#fafbfd]">
                    <td className="px-4 py-2">
                      <Link href={`/app/requests/${r.id}`} className="font-medium text-ink after:absolute after:inset-0 focus-visible:outline-none group-focus-within:underline">
                        {r.businessName}
                      </Link>
                      <div className="text-[12px] text-muted">{r.campaignName}</div>
                    </td>
                    <td className="tabular px-4 py-2 font-mono text-[12px] text-ink-2">{r.reference}</td>
                    <td className="px-4 py-2">
                      <Status tone={RESPONSE_STATUS[r.responseStatus]?.tone ?? "neutral"}>{RESPONSE_STATUS[r.responseStatus]?.label ?? r.responseStatus}</Status>
                      {r.operation === "normal" && <div className="text-[12px] text-muted">Open as normal</div>}
                    </td>
                    <td className="px-4 py-2">
                      <Status tone={IMPLEMENTATION_STATUS[r.implementationStatus]?.tone ?? "neutral"}>{IMPLEMENTATION_STATUS[r.implementationStatus]?.label}</Status>
                      {(r.needsReverification || r.riskFlags.length > 0) && (
                        <div className="mt-0.5 flex items-center gap-1 text-[12px] text-warning">
                          <TriangleAlert size={12} aria-hidden />
                          {r.needsReverification ? "Amended after setup" : "Call forwarding — verify"}
                        </div>
                      )}
                    </td>
                    <td className="tabular px-4 py-2 text-ink-2">{r.closureStartsAt ? formatInstant(r.closureStartsAt, r.timezone) : <span className="text-subtle">—</span>}</td>
                    <td className="px-4 py-2 text-ink-2">{r.assignedName ?? <span className="text-subtle">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {(page > 1 || hasMore) && (
        <div className="mt-4 flex justify-end gap-2">
          {page > 1 && (
            <Link className={buttonClass("secondary", "sm")} href={href({ page: page - 1 })}>
              Previous
            </Link>
          )}
          {hasMore && (
            <Link className={buttonClass("secondary", "sm")} href={href({ page: page + 1 })}>
              Next
            </Link>
          )}
        </div>
      )}
    </>
  );
}
