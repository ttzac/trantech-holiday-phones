import { Briefcase, Building2, Globe, Mail, MapPin, Phone, Tag, User } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/staff/action-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { can, requireStaff } from "@/lib/auth/staff";
import { IMPLEMENTATION_STATUS, JURISDICTIONS, RESPONSE_STATUS } from "@/lib/labels";
import { getClient } from "@/lib/staff/clients";
import { AU_TIMEZONES, formatInstant } from "@/lib/time";
import { archiveClientAction, contactAction, hoursAction, locationAction, systemAction, updateClientAction } from "../actions";
import { ClientFields } from "../client-form";
import { DeleteClient } from "./delete-client";

export const metadata: Metadata = { title: "Client" };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function Edit({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center rounded-xs text-base font-medium text-accent-text outline-none hover:underline focus-visible:shadow-focus [&::-webkit-details-marker]:hidden">{summary}</summary>
      <div className="mt-3 rounded-md bg-subtle p-4">{children}</div>
    </details>
  );
}

export default async function ClientPage({ params }: PageProps<"/app/clients/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const staff = await requireStaff();
  const data = await getClient(staff, id);
  if (!data) notFound();
  const { client: c } = data;
  const admin = can(staff, "admin");

  const contactForm = (contact?: (typeof data.contacts)[number]) => (
    <ActionForm action={contactAction} className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
      <input type="hidden" name="clientId" value={c.id} />
      {contact && <input type="hidden" name="contactId" value={contact.id} />}
      <Input icon={<User aria-hidden />} label="Name" name="fullName" isRequired defaultValue={contact?.fullName} />
      <Input icon={<Briefcase aria-hidden />} label="Role (optional)" name="roleTitle" defaultValue={contact?.roleTitle ?? ""} />
      <Input icon={<Mail aria-hidden />} label="Email (optional)" name="email" type="email" defaultValue={contact?.email ?? ""} />
      <Input icon={<Phone aria-hidden />} label="Phone (optional)" name="phone" defaultValue={contact?.phone ?? ""} />
      <Checkbox name="isPrimary" defaultSelected={contact?.isPrimary ?? data.contacts.length === 0}>
        Primary contact
      </Checkbox>
      <Checkbox name="receivesInvitations" defaultSelected={contact?.receivesInvitations ?? true}>
        Receives invitations
      </Checkbox>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <SubmitButton variant="secondary" size="sm">
          {contact ? "Save contact" : "Add contact"}
        </SubmitButton>
        {contact && (
          <Button type="submit" name="op" value="delete" variant="danger-soft" size="sm">
            Remove
          </Button>
        )}
      </div>
    </ActionForm>
  );

  const locationForm = (l?: (typeof data.locations)[number]) => (
    <ActionForm action={locationAction} className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
      <input type="hidden" name="clientId" value={c.id} />
      {l && <input type="hidden" name="locationId" value={l.id} />}
      <Input icon={<Building2 aria-hidden />} label="Name" name="name" isRequired defaultValue={l?.name} />
      <Input icon={<MapPin aria-hidden />} label="Address (optional)" name="address" defaultValue={l?.address ?? ""} />
      <Select icon={<MapPin aria-hidden />} label="State" name="jurisdiction" defaultValue={l?.jurisdiction ?? c.jurisdiction} options={JURISDICTIONS.map((j) => ({ value: j, label: j }))} />
      <Select icon={<Globe aria-hidden />} label="Timezone" name="timezone" defaultValue={l?.timezone ?? c.timezone} options={AU_TIMEZONES.map((t) => ({ value: t.value, label: t.label }))} />
      <Input icon={<MapPin aria-hidden />} label="Holiday region (optional)" name="holidayRegion" defaultValue={l?.holidayRegion ?? ""} />
      <div className="flex flex-wrap items-end gap-2">
        <SubmitButton variant="secondary" size="sm">
          {l ? "Save location" : "Add location"}
        </SubmitButton>
      </div>
    </ActionForm>
  );

  const systemForm = (s?: (typeof data.systems)[number]) => (
    <ActionForm action={systemAction} className="grid gap-x-6 gap-y-6 sm:grid-cols-2">
      <input type="hidden" name="clientId" value={c.id} />
      {s && <input type="hidden" name="systemId" value={s.id} />}
      <Input icon={<Phone aria-hidden />} label="Name" name="name" isRequired defaultValue={s?.name} placeholder="Main reception" />
      <Input icon={<Tag aria-hidden />} label="Maxo reference (optional)" name="maxoReference" defaultValue={s?.maxoReference ?? ""} inputClassName="font-mono" />
      <Input icon={<Phone aria-hidden />} label="Phone numbers (optional)" name="phoneNumbers" description="Separate with commas." defaultValue={s?.phoneNumbers.join(", ")} />
      <Select icon={<Building2 aria-hidden />} label="Location (optional)" name="locationId" defaultValue={s?.locationId ?? ""} options={[{ value: "", label: "Whole business" }, ...data.locations.filter((l) => !l.isArchived).map((l) => ({ value: l.id, label: l.name }))]} />
      <Textarea label="Normal arrangement (optional)" name="currentArrangement" description="How calls are normally handled. Helps when restoring after a holiday." rows={3} defaultValue={s?.currentArrangement} className="sm:col-span-2" />
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <SubmitButton variant="secondary" size="sm">
          {s ? "Save phone system" : "Add phone system"}
        </SubmitButton>
      </div>
    </ActionForm>
  );

  return (
    <>
      <PageHeader
        back={{ href: "/app/clients", label: "Clients" }}
        title={c.businessName}
        description={`${c.jurisdiction} · ${c.timezone.replace("Australia/", "")}${c.maxoReference ? ` · Maxo ${c.maxoReference}` : ""}`}
        actions={
          admin && (
            <div className="flex flex-wrap items-center gap-2">
              <ActionForm action={archiveClientAction} confirm={c.isArchived ? undefined : "Archive this client? Their live links stop working. History is kept."}>
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="archived" value={c.isArchived ? "0" : "1"} />
                <SubmitButton variant={c.isArchived ? "secondary" : "danger"} size="sm">
                  {c.isArchived ? "Restore client" : "Archive"}
                </SubmitButton>
              </ActionForm>
              <DeleteClient clientId={c.id} name={c.businessName} hasHistory={data.hasHistory} />
            </div>
          )
        }
      />
      {c.isArchived && (
        <Alert tone="warning" title="This client is archived." className="mb-6">
          Their history is kept but they can&apos;t be added to campaigns.
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="flex flex-col gap-group">
          <Panel title="Details">
            <ActionForm action={updateClientAction}>
              <input type="hidden" name="id" value={c.id} />
              <ClientFields values={c} groups={data.groups} groupIds={data.groupIds} templates={data.templates} disabled={!admin} submitLabel="Save details" />
            </ActionForm>
          </Panel>

          <Panel title="Normal trading hours" description="Used to pre-fill closing and reopening times for this client.">
            <ActionForm action={hoursAction}>
              <input type="hidden" name="clientId" value={c.id} />
              <fieldset disabled={!admin} className="flex flex-col gap-item">
                {DAYS.map((day, i) => {
                  const h = data.hours.find((x) => x.weekday === i);
                  return (
                    <div key={day} className="grid grid-cols-[88px_1fr_1fr_auto] items-center gap-3 text-base">
                      <span className="text-fg-secondary">{day}</span>
                      <Input aria-label={`${day} opens`} type="time" name={`opens_${i}`} defaultValue={h?.opens?.slice(0, 5) ?? (i < 5 ? "08:30" : "")} isDisabled={!admin} inputClassName="h-9" />
                      <Input aria-label={`${day} closes`} type="time" name={`closes_${i}`} defaultValue={h?.closes?.slice(0, 5) ?? (i < 5 ? "17:00" : "")} isDisabled={!admin} inputClassName="h-9" />
                      <Checkbox name={`closed_${i}`} defaultSelected={h ? h.isClosed : i >= 5} isDisabled={!admin} className="text-fg-secondary">
                        Closed
                      </Checkbox>
                    </div>
                  );
                })}
                {admin && (
                  <div className="pt-2">
                    <SubmitButton variant="secondary" size="sm">
                      Save hours
                    </SubmitButton>
                  </div>
                )}
              </fieldset>
            </ActionForm>
          </Panel>
        </div>

        <div className="flex flex-col gap-group">
          <Panel title="Contacts" description="Invitations go to the primary contact who receives invitations.">
            <ul className="divide-y divide-line-subtle">
              {data.contacts.map((ct) => (
                <li key={ct.id} className="space-y-1 py-3 text-base first:pt-0 last:pb-0">
                  <p className="font-medium text-fg">
                    {ct.fullName}
                    {ct.isPrimary && <span className="font-normal text-fg-muted"> · primary</span>}
                    {!ct.receivesInvitations && <span className="font-normal text-fg-muted"> · no invitations</span>}
                  </p>
                  <p className="text-fg-secondary">{[ct.roleTitle, ct.email, ct.phone].filter(Boolean).join(" · ") || "No details"}</p>
                  {admin && <Edit summary="Edit">{contactForm(ct)}</Edit>}
                </li>
              ))}
              {data.contacts.length === 0 && <li className="text-base text-warning-text">No contacts. Add one so invitations can be emailed.</li>}
            </ul>
            {admin && (
              <div className="mt-4 border-t border-line-subtle pt-4">
                <Edit summary="+ Add contact">{contactForm()}</Edit>
              </div>
            )}
          </Panel>

          <Panel title="Locations" description="Only needed when the business has more than one site.">
            <ul className="divide-y divide-line-subtle">
              {data.locations.map((l) => (
                <li key={l.id} className={l.isArchived ? "space-y-1 py-3 text-base opacity-50 first:pt-0 last:pb-0" : "space-y-1 py-3 text-base first:pt-0 last:pb-0"}>
                  <p className="font-medium text-fg">
                    {l.name}
                    {l.isArchived && " (archived)"}
                  </p>
                  <p className="text-fg-secondary">{[l.address, l.jurisdiction, l.holidayRegion].filter(Boolean).join(" · ")}</p>
                  {admin && (
                    <div className="flex flex-wrap items-center gap-4">
                      <Edit summary="Edit">{locationForm(l)}</Edit>
                      <ActionForm action={locationAction}>
                        <input type="hidden" name="clientId" value={c.id} />
                        <input type="hidden" name="locationId" value={l.id} />
                        <input type="hidden" name="op" value="archive" />
                        <input type="hidden" name="archived" value={l.isArchived ? "0" : "1"} />
                        <Button type="submit" variant="ghost" size="2xs">
                          {l.isArchived ? "Restore" : "Archive"}
                        </Button>
                      </ActionForm>
                    </div>
                  )}
                </li>
              ))}
              {data.locations.length === 0 && <li className="text-base text-fg-muted">Single site.</li>}
            </ul>
            {admin && (
              <div className="mt-4 border-t border-line-subtle pt-4">
                <Edit summary="+ Add location">{locationForm()}</Edit>
              </div>
            )}
          </Panel>

          <Panel title="Phone systems">
            <ul className="divide-y divide-line-subtle">
              {data.systems.map((s) => (
                <li key={s.id} className={s.isArchived ? "space-y-1 py-3 text-base opacity-50 first:pt-0 last:pb-0" : "space-y-1 py-3 text-base first:pt-0 last:pb-0"}>
                  <p className="font-medium text-fg">
                    {s.name}
                    {s.maxoReference && <span className="ml-2 font-mono text-sm font-normal text-fg-muted">{s.maxoReference}</span>}
                  </p>
                  <p className="text-fg-secondary">{s.phoneNumbers.join(", ") || "No numbers recorded"}</p>
                  {s.currentArrangement && <p className="text-fg-muted">Normally: {s.currentArrangement}</p>}
                  {admin && (
                    <div className="flex flex-wrap items-center gap-4">
                      <Edit summary="Edit">{systemForm(s)}</Edit>
                      <ActionForm action={systemAction}>
                        <input type="hidden" name="clientId" value={c.id} />
                        <input type="hidden" name="systemId" value={s.id} />
                        <input type="hidden" name="op" value="archive" />
                        <input type="hidden" name="archived" value={s.isArchived ? "0" : "1"} />
                        <Button type="submit" variant="ghost" size="2xs">
                          {s.isArchived ? "Restore" : "Archive"}
                        </Button>
                      </ActionForm>
                    </div>
                  )}
                </li>
              ))}
              {data.systems.length === 0 && <li className="text-base text-fg-muted">No phone systems recorded.</li>}
            </ul>
            {admin && (
              <div className="mt-4 border-t border-line-subtle pt-4">
                <Edit summary="+ Add phone system">{systemForm()}</Edit>
              </div>
            )}
          </Panel>

          <Panel title="Request history" flush>
            {data.requests.length === 0 ? (
              <EmptyState title="No requests yet" />
            ) : (
              <ul className="divide-y divide-line-subtle">
                {data.requests.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3 text-base">
                    <div>
                      <LinkButton href={`/app/requests/${r.id}`} tone="black">
                        {r.campaignName}
                      </LinkButton>
                      <p className="text-fg-muted">
                        <span className="font-mono text-sm">{r.reference}</span>
                        {r.lastSubmittedAt && ` · ${formatInstant(r.lastSubmittedAt, c.timezone, false)}`}
                      </p>
                    </div>
                    {r.lastSubmittedAt ? <StatusBadge tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone}>{IMPLEMENTATION_STATUS[r.implementationStatus].label}</StatusBadge> : <StatusBadge tone="neutral">{RESPONSE_STATUS[r.responseStatus].label}</StatusBadge>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
