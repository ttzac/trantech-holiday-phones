import type { ReactNode } from "react";
import { BookUser, Building2, FileText, Globe, Mail, MapPin, MessageSquareText, Phone, Tag, User, Users } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { JURISDICTIONS, JURISDICTION_NAME } from "@/lib/labels";
import { AU_TIMEZONES } from "@/lib/time";

type Values = { businessName: string; jurisdiction: string; holidayRegion: string | null; timezone: string; maxoReference: string | null; preferredTemplateId: string | null; internalNotes: string };

/** Shared fields for creating and editing a client. Rendered inside an ActionForm. */
export function ClientFields({ values, groups, groupIds, templates, disabled, withContact, contactSection, submitLabel }: { values: Values; groups: { id: string; name: string }[]; groupIds: string[]; templates: { id: string; name: string }[]; disabled?: boolean; withContact?: boolean; contactSection?: ReactNode; submitLabel: string }) {
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-section">
      <FormSection icon={<Building2 aria-hidden />} title="Business" description="Where they are and how they are set up.">
      <Input icon={<Building2 aria-hidden />} label="Business name" name="businessName" isRequired maxLength={160} defaultValue={values.businessName} isDisabled={disabled} className="sm:col-span-2" />
      <Select icon={<MapPin aria-hidden />} label="State or territory" name="jurisdiction" description="Sets which public holidays are suggested." defaultValue={values.jurisdiction} isDisabled={disabled} options={JURISDICTIONS.map((j) => ({ value: j, label: JURISDICTION_NAME[j] }))} />
      <Select icon={<Globe aria-hidden />} label="Timezone" name="timezone" defaultValue={values.timezone} isDisabled={disabled} options={AU_TIMEZONES.map((t) => ({ value: t.value, label: t.label }))} />
      <Input icon={<MapPin aria-hidden />} label="Holiday region (optional)" name="holidayRegion" description="For regional holidays, e.g. Brisbane (Ekka)." maxLength={80} defaultValue={values.holidayRegion ?? ""} isDisabled={disabled} />
      <Input icon={<Tag aria-hidden />} label="Maxo account reference (optional)" name="maxoReference" maxLength={120} defaultValue={values.maxoReference ?? ""} isDisabled={disabled} inputClassName="font-mono" />
      <Select icon={<MessageSquareText aria-hidden />} label="Preferred greeting (optional)" name="preferredTemplateId" defaultValue={values.preferredTemplateId ?? ""} isDisabled={disabled} options={[{ value: "", label: "Standard" }, ...templates.map((t) => ({ value: t.id, label: t.name }))]} />
      {groups.length > 0 && (
        <fieldset className="sm:col-span-2">
          <legend className="mb-3 flex items-center gap-2 text-base font-medium text-fg"><Users className="size-[18px] text-fg-muted" aria-hidden />Groups</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {groups.map((g) => (
              <Checkbox key={g.id} name="groupIds" value={g.id} defaultSelected={groupIds.includes(g.id)} isDisabled={disabled}>
                {g.name}
              </Checkbox>
            ))}
          </div>
        </fieldset>
      )}
      </FormSection>
      {withContact && (
        <FormSection icon={<BookUser aria-hidden />} title="Primary contact" description="Who we email invitations to.">
          <Input icon={<User aria-hidden />} label="Contact name (optional)" name="contactName" maxLength={120} />
          <Input icon={<Phone aria-hidden />} label="Contact phone (optional)" name="contactPhone" description="Used to verify forwarding requests." />
          <Input className="sm:col-span-2" icon={<Mail aria-hidden />} label="Contact email (optional)" name="contactEmail" type="email" description="Invitations are sent here." />
        </FormSection>
      )}
      {contactSection && <div>{contactSection}</div>}
      <FormSection icon={<FileText aria-hidden />} title="Notes" columns={1}>
      <Textarea label="Internal notes (optional)" name="internalNotes" description="Staff only. Never shown to the client." maxLength={5000} defaultValue={values.internalNotes} isDisabled={disabled} />
      </FormSection>
      {!disabled && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-8">
          <SubmitButton size="lg" pendingLabel="Saving…">{submitLabel}</SubmitButton>
        </div>
      )}
    </fieldset>
  );
}
