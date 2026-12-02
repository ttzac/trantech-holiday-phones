import type { Metadata } from "next";
import Link from "next/link";
import { BookUser, Download, Plus, Upload } from "lucide-react";
import { ActionForm } from "@/components/staff/action-form";
import { buttonClass, cx, Empty, LinkButton, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { JURISDICTIONS } from "@/lib/labels";
import { listClients } from "@/lib/staff/clients";
import { groupAction } from "./actions";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: PageProps<"/app/clients">) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const groupId = typeof sp.group === "string" && /^[0-9a-f-]{36}$/.test(sp.group) ? sp.group : undefined;
  const jurisdiction = typeof sp.state === "string" && (JURISDICTIONS as readonly string[]).includes(sp.state) ? sp.state : undefined;
  const archived = sp.archived === "1";
  const [clients, groups] = await Promise.all([
    listClients(staff, { q, groupId, archived, jurisdiction }),
    asStaff(staff, (tx) => tx<{ id: string; name: string; members: number }[]>`
      select g.id, g.name, count(m.client_id)::int as members from app.client_groups g left join app.client_group_members m on m.group_id = g.id group by g.id order by g.name`),
  ]);
  const admin = can(staff, "admin");

  return (
    <>
      <PageHeader
        title="Clients"
        description="Businesses, their contacts, sites and phone systems."
        actions={
          <>
            <a href="/api/export/clients" className={buttonClass("secondary", "sm")}>
              <Download size={14} aria-hidden /> Export
            </a>
            {admin && (
              <>
                <LinkButton href="/app/clients/import" size="sm">
                  <Upload size={14} aria-hidden /> Import CSV
                </LinkButton>
                <LinkButton href="/app/clients/directory" size="sm">
                  <BookUser size={14} aria-hidden /> Autotask directory
                </LinkButton>
                <LinkButton href="/app/clients/new" variant="primary">
                  <Plus size={16} aria-hidden /> Add client
                </LinkButton>
              </>
            )}
          </>
        }
      />

      <form action="/app/clients" className="mb-4 flex flex-wrap items-center gap-2">
        <label htmlFor="q" className="sr-only">
          Search
        </label>
        <input id="q" name="q" defaultValue={q} placeholder="Name, contact, email or Maxo ID" className="control h-8 min-h-8 w-64 py-1 text-[13px]" />
        <select name="state" defaultValue={jurisdiction ?? ""} aria-label="State" className="control h-8 min-h-8 w-28 py-0 text-[13px]">
          <option value="">All states</option>
          {JURISDICTIONS.map((j) => (
            <option key={j}>{j}</option>
          ))}
        </select>
        {groups.length > 0 && (
          <select name="group" defaultValue={groupId ?? ""} aria-label="Group" className="control h-8 min-h-8 w-44 py-0 text-[13px]">
            <option value="">All groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.members})
              </option>
            ))}
          </select>
        )}
        <label className="flex items-center gap-2 text-[13px] text-muted">
          <input type="checkbox" name="archived" value="1" defaultChecked={archived} /> Archived
        </label>
        <button className={buttonClass("secondary", "sm")}>Filter</button>
      </form>

      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--shadow-hairline)]">
        {clients.length === 0 ? (
          <Empty title={q || groupId || jurisdiction ? "No clients match" : archived ? "No archived clients" : "No clients yet"} action={admin && !q && !archived ? <LinkButton href="/app/clients/import">Import from CSV</LinkButton> : undefined}>
            {!q && !archived ? "Add clients one at a time, or import your list from a spreadsheet." : undefined}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[12px] text-muted">
                  <th className="px-4 py-2.5 font-medium">Business</th>
                  <th className="px-4 py-2.5 font-medium">Primary contact</th>
                  <th className="px-4 py-2.5 font-medium">State</th>
                  <th className="px-4 py-2.5 font-medium">Maxo</th>
                  <th className="px-4 py-2.5 text-right font-medium">Phone systems</th>
                  <th className="px-4 py-2.5 font-medium">Last request</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {clients.map((c) => (
                  <tr key={c.id} className="relative h-12 hover:bg-[#fafbfd]">
                    <td className="px-4 py-2">
                      <Link href={`/app/clients/${c.id}`} className="font-medium text-ink after:absolute after:inset-0">
                        {c.businessName}
                      </Link>
                      {c.groups.length > 0 && <div className="text-[12px] text-muted">{c.groups.join(", ")}</div>}
                    </td>
                    <td className="px-4 py-2 text-ink-2">
                      {c.primaryContact ?? <span className="text-subtle">—</span>}
                      {c.primaryEmail ? <div className="text-[12px] text-muted">{c.primaryEmail}</div> : <div className="text-[12px] text-warning">No email</div>}
                    </td>
                    <td className="px-4 py-2 text-ink-2">{c.jurisdiction}</td>
                    <td className="px-4 py-2 font-mono text-[12px] text-ink-2">{c.maxoReference ?? <span className="text-subtle">—</span>}</td>
                    <td className="tabular px-4 py-2 text-right">{c.systems}</td>
                    <td className="px-4 py-2 text-ink-2">{c.lastRequest ?? <span className="text-subtle">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {admin && (
        <section className="mt-8 max-w-md">
          <h2 className="text-[15px] text-ink">Groups</h2>
          <p className="mt-1 text-[13px] text-muted">Use groups to select clients quickly when building a campaign.</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {groups.map((g) => (
              <li key={g.id}>
                <Link href={`/app/clients?group=${g.id}`} className={cx("inline-flex h-7 items-center rounded-[var(--radius-control)] border border-line bg-surface px-2.5 text-[12px] text-ink-2 hover:border-line-strong")}>
                  {g.name} <span className="ml-1.5 text-subtle">{g.members}</span>
                </Link>
              </li>
            ))}
          </ul>
          <ActionForm action={groupAction} className="mt-3 flex gap-2" resetOnSuccess>
            <label htmlFor="group-name" className="sr-only">
              New group name
            </label>
            <input id="group-name" name="name" placeholder="New group, e.g. Medical" className="control h-8 min-h-8 py-1 text-[13px]" maxLength={80} />
            <SubmitButton variant="secondary" size="sm">
              Add group
            </SubmitButton>
          </ActionForm>
        </section>
      )}
    </>
  );
}
