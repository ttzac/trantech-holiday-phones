import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass, Empty, Panel } from "@/components/ui";
import { asStaff, requireStaff } from "@/lib/auth/staff";
import { formatInstant } from "@/lib/time";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: PageProps<"/app/settings/audit">) {
  const staff = await requireStaff("admin");
  const sp = await searchParams;
  const area = typeof sp.area === "string" && /^[a-z_]+$/.test(sp.area) ? sp.area : "";
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const before = Number(sp.before) || null;
  const rows = await asStaff(staff, (tx) => tx<{ id: number; occurredAt: Date; actorType: string; actorLabel: string | null; action: string; summary: string; entityType: string; entityId: string | null }[]>`
    select id, occurred_at, actor_type, actor_label, action, summary, entity_type, entity_id from app.audit_events
     where true ${area ? tx`and action like ${area + ".%"}` : tx``} ${q ? tx`and (summary ilike ${"%" + q + "%"} or actor_label ilike ${"%" + q + "%"})` : tx``}
       ${before ? tx`and id < ${before}` : tx``}
     order by id desc limit 100`);
  const areas = ["auth", "client", "campaign", "invitation", "request", "holiday", "template", "settings", "staff", "export", "email"];
  return (
    <Panel
      flush
      title="Audit log"
      description="Append-only. Records who did what and when. Tokens and secrets are never recorded."
      actions={
        <form className="flex gap-2" action="/app/settings/audit">
          <select name="area" defaultValue={area} aria-label="Area" className="control h-8 min-h-8 w-32 py-0 text-[13px]">
            <option value="">Everything</option>
            {areas.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <input name="q" defaultValue={q} aria-label="Search" placeholder="Search" className="control h-8 min-h-8 w-40 py-1 text-[13px]" />
          <button className={buttonClass("secondary", "sm")}>Filter</button>
        </form>
      }
    >
      {rows.length === 0 ? (
        <Empty title="No matching events" />
      ) : (
        <ol className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="grid gap-1 px-5 py-2.5 text-[13px] sm:grid-cols-[150px_170px_1fr]">
              <span className="tabular text-muted">{formatInstant(r.occurredAt, "Australia/Brisbane")}</span>
              <span className="truncate text-ink-2">{r.actorType === "staff" ? r.actorLabel : r.actorType === "client" ? `Client${r.actorLabel ? ` (${r.actorLabel})` : ""}` : "System"}</span>
              <span>
                <span className="text-ink">{r.summary}</span>
                <span className="ml-2 font-mono text-[11px] text-subtle">{r.action}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {rows.length === 100 && (
        <div className="border-t border-line px-5 py-3">
          <Link className={buttonClass("secondary", "sm")} href={`/app/settings/audit?${new URLSearchParams({ area, q, before: String(rows[rows.length - 1].id) })}`}>
            Older
          </Link>
        </div>
      )}
    </Panel>
  );
}
