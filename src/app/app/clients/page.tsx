import type { Metadata } from "next";
import { BookUser, Download, Plus, Search, Upload } from "lucide-react";
import { ActionForm } from "@/components/staff/action-form";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { TableContainer } from "@/components/ui/table";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { JURISDICTIONS } from "@/lib/labels";
import { listClients } from "@/lib/staff/clients";
import { groupAction } from "./actions";

export const metadata: Metadata = { title: "Clients" };

const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]";
const td = "border-b border-line-subtle px-3 py-3 text-fg";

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
            <ButtonLink href="/api/export/clients" download variant="secondary" size="sm" leadingIcon={<Download aria-hidden />}>
              Export
            </ButtonLink>
            {admin && (
              <>
                <ButtonLink href="/app/clients/import" variant="secondary" size="sm" leadingIcon={<Upload aria-hidden />}>
                  Import CSV
                </ButtonLink>
                <ButtonLink href="/app/clients/directory" variant="secondary" size="sm" leadingIcon={<BookUser aria-hidden />}>
                  Autotask directory
                </ButtonLink>
                <ButtonLink href="/app/clients/new" variant="primary" size="sm" leadingIcon={<Plus aria-hidden />}>
                  Add client
                </ButtonLink>
              </>
            )}
          </>
        }
      />

      <form action="/app/clients" className="mb-4 flex flex-wrap items-center gap-2">
        <Input name="q" aria-label="Search" defaultValue={q} placeholder="Name, contact, email or Maxo ID" icon={<Search aria-hidden />} className="w-72 [&>div]:h-8" />
        <Select name="state" aria-label="State" size="sm" className="w-36" defaultValue={jurisdiction ?? ""} options={[{ value: "", label: "All states" }, ...JURISDICTIONS.map((j) => ({ value: j, label: j }))]} />
        {groups.length > 0 && (
          <Select name="group" aria-label="Group" size="sm" className="w-52" defaultValue={groupId ?? ""} options={[{ value: "", label: "All groups" }, ...groups.map((g) => ({ value: g.id, label: `${g.name} (${g.members})` }))]} />
        )}
        <Checkbox name="archived" value="1" defaultSelected={archived} className="px-1">
          Archived
        </Checkbox>
        <Button type="submit" variant="secondary" size="xs">
          Filter
        </Button>
      </form>

      <Panel flush>
        {clients.length === 0 ? (
          <EmptyState
            title={q || groupId || jurisdiction ? "No clients match" : archived ? "No archived clients" : "No clients yet"}
            description={!q && !archived ? "Add clients one at a time, or import your list from a spreadsheet." : undefined}
            actions={
              admin && !q && !archived ? (
                <ButtonLink href="/app/clients/import" variant="primary" size="sm">
                  Import from CSV
                </ButtonLink>
              ) : undefined
            }
          />
        ) : (
          <TableContainer>
            <table aria-label="Clients" className="w-full min-w-190 border-separate border-spacing-0 text-base">
              <thead className="bg-subtle">
                <tr>
                  <th scope="col" className={th}>Business</th>
                  <th scope="col" className={th}>Primary contact</th>
                  <th scope="col" className={th}>State</th>
                  <th scope="col" className={th}>Maxo</th>
                  <th scope="col" className={`${th} text-right`}>Phone systems</th>
                  <th scope="col" className={th}>Last request</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr key={c.id} className="relative hover:bg-subtle [&:last-child>td]:border-0">
                    <td className={td}>
                      <LinkButton href={`/app/clients/${c.id}`} tone="black" className="after:absolute after:inset-0">
                        {c.businessName}
                      </LinkButton>
                      {c.groups.length > 0 && <div className="text-sm text-fg-muted">{c.groups.join(", ")}</div>}
                    </td>
                    <td className={td}>
                      {c.primaryContact ?? <span className="text-fg-muted">—</span>}
                      {c.primaryEmail ? <div className="text-sm text-fg-muted">{c.primaryEmail}</div> : <div className="text-sm text-warning-text">No email</div>}
                    </td>
                    <td className={`${td} text-fg-secondary`}>{c.jurisdiction}</td>
                    <td className={`${td} font-mono text-sm text-fg-secondary`}>{c.maxoReference ?? <span className="text-fg-muted">—</span>}</td>
                    <td className={`${td} tabular text-right`}>{c.systems}</td>
                    <td className={`${td} text-fg-secondary`}>{c.lastRequest ?? <span className="text-fg-muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableContainer>
        )}
      </Panel>

      {admin && (
        <Panel className="mt-8 max-w-md" title="Groups" description="Use groups to select clients quickly when building a campaign.">
          <ul className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <li key={g.id}>
                <ButtonLink href={`/app/clients?group=${g.id}`} variant="secondary" size="2xs">
                  {g.name} <span className="tabular text-fg-muted">{g.members}</span>
                </ButtonLink>
              </li>
            ))}
          </ul>
          <ActionForm action={groupAction} className="mt-4" resetOnSuccess>
            <div className="flex items-start gap-2">
              <Input name="name" aria-label="New group name" placeholder="New group, e.g. Medical" maxLength={80} className="min-w-0 flex-1" />
              <SubmitButton variant="secondary">Add group</SubmitButton>
            </div>
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
