import type { ReactNode } from "react";
import { Field } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { JURISDICTIONS, JURISDICTION_NAME } from "@/lib/labels";
import { AU_TIMEZONES } from "@/lib/time";

type Values = { businessName: string; jurisdiction: string; holidayRegion: string | null; timezone: string; maxoReference: string | null; preferredTemplateId: string | null; internalNotes: string };

/** Shared fields for creating and editing a client. Rendered inside an ActionForm. */
export function ClientFields({ values, groups, groupIds, templates, disabled, withContact, contactSection, submitLabel }: { values: Values; groups: { id: string; name: string }[]; groupIds: string[]; templates: { id: string; name: string }[]; disabled?: boolean; withContact?: boolean; contactSection?: ReactNode; submitLabel: string }) {
  return (
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      <Field label="Business name" htmlFor="businessName" className="sm:col-span-2">
        <input id="businessName" name="businessName" required maxLength={160} defaultValue={values.businessName} className="control" />
      </Field>
      <Field label="State or territory" htmlFor="jurisdiction" hint="Sets which public holidays are suggested.">
        <select id="jurisdiction" name="jurisdiction" defaultValue={values.jurisdiction} className="control">
          {JURISDICTIONS.map((j) => (
            <option key={j} value={j}>
              {JURISDICTION_NAME[j]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Timezone" htmlFor="timezone">
        <select id="timezone" name="timezone" defaultValue={values.timezone} className="control">
          {AU_TIMEZONES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Holiday region" htmlFor="holidayRegion" optional hint="For regional holidays, e.g. Brisbane (Ekka).">
        <input id="holidayRegion" name="holidayRegion" maxLength={80} defaultValue={values.holidayRegion ?? ""} className="control" />
      </Field>
      <Field label="Maxo account reference" htmlFor="maxoReference" optional>
        <input id="maxoReference" name="maxoReference" maxLength={120} defaultValue={values.maxoReference ?? ""} className="control font-mono" />
      </Field>
      <Field label="Preferred greeting" htmlFor="preferredTemplateId" optional>
        <select id="preferredTemplateId" name="preferredTemplateId" defaultValue={values.preferredTemplateId ?? ""} className="control">
          <option value="">Standard</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </Field>
      {groups.length > 0 && (
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Groups</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {groups.map((g) => (
              <label key={g.id} className="flex items-center gap-2 text-[13px] text-ink-2">
                <input type="checkbox" name="groupIds" value={g.id} defaultChecked={groupIds.includes(g.id)} /> {g.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {withContact && (
        <>
          <Field label="Primary contact name" htmlFor="contactName" optional>
            <input id="contactName" name="contactName" maxLength={120} className="control" />
          </Field>
          <Field label="Contact email" htmlFor="contactEmail" optional hint="Invitations are sent here.">
            <input id="contactEmail" name="contactEmail" type="email" className="control" />
          </Field>
          <Field label="Contact phone" htmlFor="contactPhone" optional hint="Used to verify forwarding requests.">
            <input id="contactPhone" name="contactPhone" className="control" />
          </Field>
        </>
      )}
      {contactSection && <div className="sm:col-span-2">{contactSection}</div>}
      <Field label="Internal notes" htmlFor="internalNotes" optional className="sm:col-span-2" hint="Staff only. Never shown to the client.">
        <textarea id="internalNotes" name="internalNotes" maxLength={5000} defaultValue={values.internalNotes} className="control" />
      </Field>
      {!disabled && (
        <div className="sm:col-span-2">
          <SubmitButton pendingLabel="Saving…">{submitLabel}</SubmitButton>
        </div>
      )}
    </fieldset>
  );
}
