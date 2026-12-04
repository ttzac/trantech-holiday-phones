import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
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
        <form className="flex items-center gap-2" action="/app/settings/audit">
          <Select name="area" aria-label="Area" size="sm" className="w-36" defaultValue={area} options={[{ value: "", label: "Everything" }, ...areas.map((a) => ({ value: a, label: a }))]} />
          <Input name="q" defaultValue={q} aria-label="Search" placeholder="Search" className="w-40" inputClassName="h-8" />
          <Button type="submit" variant="secondary" size="xs">
            Filter
          </Button>
        </form>
      }
    >
      {rows.length === 0 ? (
        <EmptyState title="No matching events" description="Try a different area or search term." />
      ) : (
        <ol className="divide-y divide-line-subtle">
          {rows.map((r) => (
            <li key={r.id} className="grid gap-1 px-5 py-3 text-base sm:grid-cols-[170px_170px_1fr]">
              <span className="tabular text-fg-muted">{formatInstant(r.occurredAt, "Australia/Brisbane")}</span>
              <span className="truncate text-fg-secondary">{r.actorType === "staff" ? r.actorLabel : r.actorType === "client" ? `Client${r.actorLabel ? ` (${r.actorLabel})` : ""}` : "System"}</span>
              <span>
                <span className="text-fg">{r.summary}</span>
                <span className="ml-2 font-mono text-sm text-fg-muted">{r.action}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {rows.length === 100 && (
        <div className="border-t border-line-subtle px-5 py-3">
          <ButtonLink variant="secondary" size="xs" href={`/app/settings/audit?${new URLSearchParams({ area, q, before: String(rows[rows.length - 1].id) })}`}>
            Older
          </ButtonLink>
        </div>
      )}
    </Panel>
  );
}
