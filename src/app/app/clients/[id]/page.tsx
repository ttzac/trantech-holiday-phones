import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/staff/action-form";
import { buttonClass, Empty, Field, Notice, PageHeader, Panel, Status } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { can, requireStaff } from "@/lib/auth/staff";
import { IMPLEMENTATION_STATUS, JURISDICTIONS, RESPONSE_STATUS } from "@/lib/labels";
import { getClient } from "@/lib/staff/clients";
import { AU_TIMEZONES, formatInstant } from "@/lib/time";
import { archiveClientAction, contactAction, hoursAction, locationAction, systemAction, updateClientAction } from "../actions";
import { ClientFields } from "../client-form";

export const metadata: Metadata = { title: "Client" };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function Edit({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-[13px] text-accent-ink hover:underline [&::-webkit-details-marker]:hidden">{summary}</summary>
      <div className="mt-3 rounded-[var(--radius-card)] border border-line bg-[#fafbfd] p-4">{children}</div>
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
    <ActionForm action={contactAction} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="clientId" value={c.id} />
      {contact && <input type="hidden" name="contactId" value={contact.id} />}
      <Field label="Name" htmlFor={`cn-${contact?.id ?? "new"}`}>
        <input id={`cn-${contact?.id ?? "new"}`} name="fullName" required defaultValue={contact?.fullName} className="control" />
      </Field>
      <Field label="Role" htmlFor={`cr-${contact?.id ?? "new"}`} optional>
        <input id={`cr-${contact?.id ?? "new"}`} name="roleTitle" defaultValue={contact?.roleTitle ?? ""} className="control" />
      </Field>
      <Field label="Email" htmlFor={`ce-${contact?.id ?? "new"}`} optional>
        <input id={`ce-${contact?.id ?? "new"}`} name="email" type="email" defaultValue={contact?.email ?? ""} className="control" />
      </Field>
      <Field label="Phone" htmlFor={`cp-${contact?.id ?? "new"}`} optional>
        <input id={`cp-${contact?.id ?? "new"}`} name="phone" defaultValue={contact?.phone ?? ""} className="control" />
      </Field>
      <label className="flex items-center gap-2 text-[13px] text-ink-2">
        <input type="checkbox" name="isPrimary" defaultChecked={contact?.isPrimary ?? data.contacts.length === 0} /> Primary contact
      </label>
      <label className="flex items-center gap-2 text-[13px] text-ink-2">
        <input type="checkbox" name="receivesInvitations" defaultChecked={contact?.receivesInvitations ?? true} /> Receives invitations
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <SubmitButton variant="secondary" size="sm">
          {contact ? "Save contact" : "Add contact"}
        </SubmitButton>
        {contact && (
          <button name="op" value="delete" className={buttonClass("ghost", "sm", "text-danger")}>
            Remove
          </button>
        )}
      </div>
    </ActionForm>
  );

  const locationForm = (l?: (typeof data.locations)[number]) => (
    <ActionForm action={locationAction} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="clientId" value={c.id} />
      {l && <input type="hidden" name="locationId" value={l.id} />}
      <Field label="Name" htmlFor={`ln-${l?.id ?? "new"}`}>
        <input id={`ln-${l?.id ?? "new"}`} name="name" required defaultValue={l?.name} className="control" />
      </Field>
      <Field label="Address" htmlFor={`la-${l?.id ?? "new"}`} optional>
        <input id={`la-${l?.id ?? "new"}`} name="address" defaultValue={l?.address ?? ""} className="control" />
      </Field>
      <Field label="State" htmlFor={`lj-${l?.id ?? "new"}`}>
        <select id={`lj-${l?.id ?? "new"}`} name="jurisdiction" defaultValue={l?.jurisdiction ?? c.jurisdiction} className="control">
          {JURISDICTIONS.map((j) => (
            <option key={j}>{j}</option>
          ))}
        </select>
      </Field>
      <Field label="Timezone" htmlFor={`lt-${l?.id ?? "new"}`}>
        <select id={`lt-${l?.id ?? "new"}`} name="timezone" defaultValue={l?.timezone ?? c.timezone} className="control">
          {AU_TIMEZONES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Holiday region" htmlFor={`lr-${l?.id ?? "new"}`} optional>
        <input id={`lr-${l?.id ?? "new"}`} name="holidayRegion" defaultValue={l?.holidayRegion ?? ""} className="control" />
      </Field>
      <div className="flex items-end gap-2">
        <SubmitButton variant="secondary" size="sm">
          {l ? "Save location" : "Add location"}
        </SubmitButton>
      </div>
    </ActionForm>
  );

  const systemForm = (s?: (typeof data.systems)[number]) => (
    <ActionForm action={systemAction} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="clientId" value={c.id} />
      {s && <input type="hidden" name="systemId" value={s.id} />}
      <Field label="Name" htmlFor={`sn-${s?.id ?? "new"}`}>
        <input id={`sn-${s?.id ?? "new"}`} name="name" required defaultValue={s?.name} className="control" placeholder="Main reception" />
      </Field>
      <Field label="Maxo reference" htmlFor={`sm-${s?.id ?? "new"}`} optional>
        <input id={`sm-${s?.id ?? "new"}`} name="maxoReference" defaultValue={s?.maxoReference ?? ""} className="control font-mono" />
      </Field>
      <Field label="Phone numbers" htmlFor={`sp-${s?.id ?? "new"}`} optional hint="Separate with commas.">
        <input id={`sp-${s?.id ?? "new"}`} name="phoneNumbers" defaultValue={s?.phoneNumbers.join(", ")} className="control" />
      </Field>
      <Field label="Location" htmlFor={`sl-${s?.id ?? "new"}`} optional>
        <select id={`sl-${s?.id ?? "new"}`} name="locationId" defaultValue={s?.locationId ?? ""} className="control">
          <option value="">Whole business</option>
          {data.locations
            .filter((l) => !l.isArchived)
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Normal arrangement" htmlFor={`sa-${s?.id ?? "new"}`} optional className="sm:col-span-2" hint="How calls are normally handled. Helps when restoring after a holiday.">
        <textarea id={`sa-${s?.id ?? "new"}`} name="currentArrangement" defaultValue={s?.currentArrangement} className="control min-h-[64px]" />
      </Field>
      <div>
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
            <ActionForm action={archiveClientAction} confirm={c.isArchived ? undefined : "Archive this client? Their live links stop working. History is kept."}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="archived" value={c.isArchived ? "0" : "1"} />
              <SubmitButton variant={c.isArchived ? "secondary" : "danger"} size="sm">
                {c.isArchived ? "Restore client" : "Archive"}
              </SubmitButton>
            </ActionForm>
          )
        }
      />
      {c.isArchived && <Notice tone="warning" className="mb-6">This client is archived. Their history is kept but they can&apos;t be added to campaigns.</Notice>}

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Panel title="Details">
            <ActionForm action={updateClientAction}>
              <input type="hidden" name="id" value={c.id} />
              <ClientFields values={c} groups={data.groups} groupIds={data.groupIds} templates={data.templates} disabled={!admin} submitLabel="Save details" />
            </ActionForm>
          </Panel>

          <Panel title="Normal trading hours" description="Used to pre-fill closing and reopening times for this client.">
            <ActionForm action={hoursAction}>
              <input type="hidden" name="clientId" value={c.id} />
              <fieldset disabled={!admin} className="space-y-2">
                {DAYS.map((day, i) => {
                  const h = data.hours.find((x) => x.weekday === i);
                  return (
                    <div key={day} className="grid grid-cols-[96px_1fr_1fr_auto] items-center gap-2 text-[13px]">
                      <span className="text-ink-2">{day}</span>
                      <input aria-label={`${day} opens`} type="time" name={`opens_${i}`} defaultValue={h?.opens?.slice(0, 5) ?? (i < 5 ? "08:30" : "")} className="control h-8 min-h-8 py-1" />
                      <input aria-label={`${day} closes`} type="time" name={`closes_${i}`} defaultValue={h?.closes?.slice(0, 5) ?? (i < 5 ? "17:00" : "")} className="control h-8 min-h-8 py-1" />
                      <label className="flex items-center gap-1.5 text-muted">
                        <input type="checkbox" name={`closed_${i}`} defaultChecked={h ? h.isClosed : i >= 5} /> Closed
                      </label>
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

        <div className="space-y-6">
          <Panel title="Contacts" description="Invitations go to the primary contact who receives invitations.">
            <ul className="space-y-4">
              {data.contacts.map((ct) => (
                <li key={ct.id} className="text-[13px]">
                  <p className="font-medium text-ink">
                    {ct.fullName}
                    {ct.isPrimary && <span className="font-normal text-muted"> · primary</span>}
                    {!ct.receivesInvitations && <span className="font-normal text-muted"> · no invitations</span>}
                  </p>
                  <p className="text-ink-2">{[ct.roleTitle, ct.email, ct.phone].filter(Boolean).join(" · ") || "No details"}</p>
                  {admin && <Edit summary="Edit">{contactForm(ct)}</Edit>}
                </li>
              ))}
              {data.contacts.length === 0 && <li className="text-[13px] text-warning">No contacts. Add one so invitations can be emailed.</li>}
            </ul>
            {admin && (
              <div className="mt-4 border-t border-line pt-4">
                <Edit summary="+ Add contact">{contactForm()}</Edit>
              </div>
            )}
          </Panel>

          <Panel title="Locations" description="Only needed when the business has more than one site.">
            <ul className="space-y-3">
              {data.locations.map((l) => (
                <li key={l.id} className={l.isArchived ? "text-[13px] opacity-50" : "text-[13px]"}>
                  <p className="font-medium text-ink">
                    {l.name}
                    {l.isArchived && " (archived)"}
                  </p>
                  <p className="text-ink-2">{[l.address, l.jurisdiction, l.holidayRegion].filter(Boolean).join(" · ")}</p>
                  {admin && (
                    <div className="flex gap-4">
                      <Edit summary="Edit">{locationForm(l)}</Edit>
                      <ActionForm action={locationAction}>
                        <input type="hidden" name="clientId" value={c.id} />
                        <input type="hidden" name="locationId" value={l.id} />
                        <input type="hidden" name="op" value="archive" />
                        <input type="hidden" name="archived" value={l.isArchived ? "0" : "1"} />
                        <button className="text-[13px] text-muted hover:underline">{l.isArchived ? "Restore" : "Archive"}</button>
                      </ActionForm>
                    </div>
                  )}
                </li>
              ))}
              {data.locations.length === 0 && <li className="text-[13px] text-muted">Single site.</li>}
            </ul>
            {admin && (
              <div className="mt-4 border-t border-line pt-4">
                <Edit summary="+ Add location">{locationForm()}</Edit>
              </div>
            )}
          </Panel>

          <Panel title="Phone systems">
            <ul className="space-y-3">
              {data.systems.map((s) => (
                <li key={s.id} className={s.isArchived ? "text-[13px] opacity-50" : "text-[13px]"}>
                  <p className="font-medium text-ink">
                    {s.name}
                    {s.maxoReference && <span className="ml-2 font-mono text-[12px] font-normal text-muted">{s.maxoReference}</span>}
                  </p>
                  <p className="text-ink-2">{s.phoneNumbers.join(", ") || "No numbers recorded"}</p>
                  {s.currentArrangement && <p className="text-muted">Normally: {s.currentArrangement}</p>}
                  {admin && (
                    <div className="flex gap-4">
                      <Edit summary="Edit">{systemForm(s)}</Edit>
                      <ActionForm action={systemAction}>
                        <input type="hidden" name="clientId" value={c.id} />
                        <input type="hidden" name="systemId" value={s.id} />
                        <input type="hidden" name="op" value="archive" />
                        <input type="hidden" name="archived" value={s.isArchived ? "0" : "1"} />
                        <button className="text-[13px] text-muted hover:underline">{s.isArchived ? "Restore" : "Archive"}</button>
                      </ActionForm>
                    </div>
                  )}
                </li>
              ))}
              {data.systems.length === 0 && <li className="text-[13px] text-muted">No phone systems recorded.</li>}
            </ul>
            {admin && (
              <div className="mt-4 border-t border-line pt-4">
                <Edit summary="+ Add phone system">{systemForm()}</Edit>
              </div>
            )}
          </Panel>

          <Panel title="Request history" flush>
            {data.requests.length === 0 ? (
              <Empty title="No requests yet" />
            ) : (
              <ul className="divide-y divide-line">
                {data.requests.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[13px]">
                    <div>
                      <Link href={`/app/requests/${r.id}`} className="font-medium text-ink hover:underline">
                        {r.campaignName}
                      </Link>
                      <p className="text-muted">
                        <span className="font-mono">{r.reference}</span>
                        {r.lastSubmittedAt && ` · ${formatInstant(r.lastSubmittedAt, c.timezone, false)}`}
                      </p>
                    </div>
                    {r.lastSubmittedAt ? <Status tone={IMPLEMENTATION_STATUS[r.implementationStatus].tone}>{IMPLEMENTATION_STATUS[r.implementationStatus].label}</Status> : <Status tone="neutral">{RESPONSE_STATUS[r.responseStatus].label}</Status>}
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
