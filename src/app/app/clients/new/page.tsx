import type { Metadata } from "next";
import { ActionForm } from "@/components/staff/action-form";
import { PageHeader, Panel } from "@/components/ui";
import { asStaff, requireStaff } from "@/lib/auth/staff";
import { createClientAction } from "../actions";
import { ClientFields } from "../client-form";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage() {
  const staff = await requireStaff("admin");
  const { groups, templates, settings } = await asStaff(staff, async (tx) => ({
    groups: await tx<{ id: string; name: string }[]>`select id, name from app.client_groups order by name`,
    templates: await tx<{ id: string; name: string }[]>`select id, name from app.greeting_templates where is_active order by sort_order`,
    settings: (await tx<{ defaultJurisdiction: string; defaultTimezone: string }[]>`select default_jurisdiction, default_timezone from app.settings where id = 1`)[0],
  }));
  return (
    <>
      <PageHeader back={{ href: "/app/clients", label: "Clients" }} title="Add client" description="Add sites and phone systems after saving." />
      <Panel className="max-w-3xl">
        <ActionForm action={createClientAction}>
          <ClientFields
            withContact
            submitLabel="Save client"
            groups={groups}
            groupIds={[]}
            templates={templates}
            values={{ businessName: "", jurisdiction: settings.defaultJurisdiction, holidayRegion: null, timezone: settings.defaultTimezone, maxoReference: null, preferredTemplateId: null, internalNotes: "" }}
          />
        </ActionForm>
      </Panel>
    </>
  );
}
