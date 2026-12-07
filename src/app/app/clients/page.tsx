import type { Metadata } from "next";
import Link from "next/link";
import { BookUser, ChevronRight, Download, MailWarning, Plus, SearchX, Upload, UsersRound, X } from "lucide-react";
import { ActionForm } from "@/components/staff/action-form";
import { ClientFilters } from "@/components/staff/client-filters";
import { Avatar, CompanyMark } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { SubmitButton } from "@/components/ui/submit-button";
import { TableContainer } from "@/components/ui/table";
import { asStaff, can, requireStaff } from "@/lib/auth/staff";
import { JURISDICTIONS } from "@/lib/labels";
import { listClients } from "@/lib/staff/clients";
import { cx } from "@/utils/cx";
import { groupAction } from "./actions";

export const metadata: Metadata = { title: "Clients" };

const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]";
const td = "border-b border-line-subtle px-3 py-item text-fg";

type Query = { q: string; state?: string; group?: string; archived: boolean };

/** The same query params the search form posts, so every link here and the form agree. */
function href(query: Query, patch: Partial<Query> = {}) {
  const n = { ...query, ...patch };
  const p = new URLSearchParams();
  if (n.q) p.set("q", n.q);
  if (n.state) p.set("state", n.state);
  if (n.group) p.set("group", n.group);
  if (n.archived) p.set("archived", "1");
  const s = p.toString();
  return `/app/clients${s ? `?${s}` : ""}`;
}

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

  const query: Query = { q: q.trim(), state: jurisdiction, group: groupId, archived };
  const activeGroup = groups.find((g) => g.id === groupId);
  const chips = [
    q.trim() && { key: "q", label: `“${q.trim()}”`, clear: href(query, { q: "" }) },
    jurisdiction && { key: "state", label: jurisdiction, clear: href(query, { state: undefined }) },
    groupId && { key: "group", label: activeGroup?.name ?? "Group", clear: href(query, { group: undefined }) },
  ].filter((c): c is { key: string; label: string; clear: string } => Boolean(c));
  const filtered = chips.length > 0;
  const noEmail = clients.filter((c) => !c.primaryEmail).length;
  const noun = clients.length === 1 ? "client" : "clients";
  const capped = clients.length >= 500;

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

      <div className="mb-item flex flex-col gap-item">
        <ClientFilters q={q} state={jurisdiction ?? ""} group={groupId ?? ""} archived={archived} states={JURISDICTIONS} groups={groups} />

        <div className="flex flex-wrap items-center gap-x-group gap-y-item">
          <nav aria-label="Client list" className="inline-flex items-center gap-0.5 rounded-[10px] bg-muted p-0.5">
            {[
              { on: !archived, label: "Active", to: href(query, { archived: false }) },
              { on: archived, label: "Archived", to: href(query, { archived: true }) },
            ].map((o) => (
              <Link
                key={o.label}
                href={o.to}
                aria-current={o.on ? "page" : undefined}
                className={cx(
                  "inline-flex h-7 items-center rounded-sm px-3 text-sm font-medium outline-none transition-colors focus-visible:shadow-focus",
                  o.on ? "bg-surface text-fg shadow-button" : "text-fg-secondary hover:text-fg",
                )}
              >
                {o.label}
              </Link>
            ))}
          </nav>

          {filtered && (
            <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <li key={c.key}>
                  <Link
                    href={c.clear}
                    aria-label={`Remove filter ${c.label}`}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full border border-accent-soft-border bg-accent-soft pl-3 pr-2 text-sm font-medium text-accent-text outline-none transition-colors hover:bg-surface focus-visible:shadow-focus"
                  >
                    {c.label}
                    <X aria-hidden className="size-3.5" />
                  </Link>
                </li>
              ))}
              <li>
                <LinkButton href={href({ q: "", archived })} tone="gray" size="sm">
                  Clear filters
                </LinkButton>
              </li>
            </ul>
          )}

          <p className="tabular ml-auto text-sm text-fg-secondary" aria-live="polite">
            {capped ? "First 500 clients" : `${clients.length} ${archived ? "archived " : ""}${noun}`}
            {noEmail > 0 && <span className="text-warning-text"> · {noEmail} without an email</span>}
          </p>
        </div>
      </div>

      <Panel flush>
        {clients.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={<SearchX />}
              title="No clients match"
              description={archived ? "Nothing archived fits these filters." : "Check the spelling, or try fewer filters. Search covers business names, contacts, emails and Maxo IDs."}
              actions={
                <ButtonLink href={href({ q: "", archived })} variant="secondary" size="sm">
                  Clear filters
                </ButtonLink>
              }
            />
          ) : archived ? (
            <EmptyState
              icon={<UsersRound />}
              title="No archived clients"
              description="Clients you archive are kept here."
              actions={
                <ButtonLink href="/app/clients" variant="secondary" size="sm">
                  Back to active clients
                </ButtonLink>
              }
            />
          ) : (
            <EmptyState
              icon={<UsersRound />}
              title="No clients yet"
              description="Add clients one at a time, or import your list from a spreadsheet."
              actions={
                admin ? (
                  <ButtonLink href="/app/clients/import" variant="primary" size="sm">
                    Import from CSV
                  </ButtonLink>
                ) : undefined
              }
            />
          )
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
                  <th scope="col" className={`${th} w-8`}>
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr key={c.id} className="group relative hover:bg-subtle [&:last-child>td]:border-0">
                    <td className={td}>
                      <div className="flex min-w-0 items-center gap-item">
                        <CompanyMark name={c.businessName} size="lg" className="bg-accent-soft text-accent-text" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-related">
                            <LinkButton href={`/app/clients/${c.id}`} tone="black" className="after:absolute after:inset-0">
                              {c.businessName}
                            </LinkButton>
                            {c.isArchived && <Badge size="sm" tone="neutral">Archived</Badge>}
                          </div>
                          {c.groups.length > 0 && <p className="mt-related truncate text-sm text-fg-muted">{c.groups.join(" · ")}</p>}
                        </div>
                      </div>
                    </td>
                    <td className={td}>
                      {c.primaryContact ? (
                        <div className="flex min-w-0 items-center gap-2">
                          <Avatar name={c.primaryContact} size="md" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{c.primaryContact}</p>
                            {c.primaryEmail ? (
                              <p className="truncate text-sm text-fg-muted">{c.primaryEmail}</p>
                            ) : (
                              <p className="inline-flex items-center gap-1 text-sm text-warning-text">
                                <MailWarning aria-hidden className="size-3.5" /> No email, can’t be invited
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <span className="text-fg-muted">No contact</span>
                          <p className="inline-flex items-center gap-1 text-sm text-warning-text">
                            <MailWarning aria-hidden className="size-3.5" /> No email
                          </p>
                        </div>
                      )}
                    </td>
                    <td className={td}>
                      <Badge size="sm" tone="neutral">{c.jurisdiction}</Badge>
                    </td>
                    <td className={`${td} font-mono text-sm text-fg-secondary`}>{c.maxoReference ?? <span className="text-fg-muted">—</span>}</td>
                    <td className={`${td} tabular text-right`}>{c.systems === 0 ? <span className="text-fg-muted">0</span> : c.systems}</td>
                    <td className={`${td} text-fg-secondary`}>{c.lastRequest ?? <span className="text-fg-muted">—</span>}</td>
                    <td className={`${td} pl-0 text-fg-disabled`}>
                      <ChevronRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:text-fg-secondary" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableContainer>
        )}
      </Panel>

      {admin && (
        <Panel className="mt-group" title="Groups" description="Use groups to select clients quickly when building a campaign.">
          <div className="grid gap-group md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:items-start">
            {groups.length > 0 ? (
              <ul aria-label="Groups" className="flex flex-wrap gap-2">
                {groups.map((g) => {
                  const on = g.id === groupId;
                  return (
                    <li key={g.id}>
                      <Link
                        href={href(query, { group: on ? undefined : g.id })}
                        aria-current={on ? "true" : undefined}
                        className={cx(
                          "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-sm font-medium outline-none transition-colors focus-visible:shadow-focus",
                          on ? "border-accent-soft-border bg-accent-soft text-accent-text" : "border-line bg-surface text-fg-secondary hover:bg-subtle hover:text-fg",
                        )}
                      >
                        {g.name}
                        <span className="tabular text-fg-muted">{g.members}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-base text-fg-secondary">No groups yet. Create one, then add clients to it from their page.</p>
            )}
            <ActionForm action={groupAction} resetOnSuccess>
              <div className="flex items-start gap-2">
                <Input name="name" aria-label="New group name" placeholder="New group, e.g. Medical" maxLength={80} className="min-w-0 flex-1" />
                <SubmitButton variant="secondary">Add group</SubmitButton>
              </div>
            </ActionForm>
          </div>
        </Panel>
      )}
    </>
  );
}
