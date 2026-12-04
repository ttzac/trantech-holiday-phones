import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { asStaff, requireStaff } from "@/lib/auth/staff";
import { directoryConfigured } from "@/lib/directory/crypto";
import { NewClientForm } from "./new-client";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage() {
  const staff = await requireStaff("admin");
  const { groups, templates, settings, directoryRows } = await asStaff(staff, async (tx) => ({
    groups: await tx<{ id: string; name: string }[]>`select id, name from app.client_groups order by name`,
    templates: await tx<{ id: string; name: string }[]>`select id, name from app.greeting_templates where is_active order by sort_order`,
    settings: (await tx<{ defaultJurisdiction: string; defaultTimezone: string }[]>`select default_jurisdiction, default_timezone from app.settings where id = 1`)[0],
    directoryRows: directoryConfigured() ? (await tx<{ n: number }[]>`select count(*)::int as n from (select 1 from app.directory_companies limit 1) d`)[0].n : 0,
  }));
  return (
    <>
      <PageHeader back={{ href: "/app/clients", label: "Clients" }} title="Add client" description="Add sites and phone systems after saving." />
      <NewClientForm
        directory={!directoryConfigured() ? "off" : directoryRows > 0 ? "ready" : "empty"}
        groups={groups}
        templates={templates}
        defaults={{ businessName: "", jurisdiction: settings.defaultJurisdiction, holidayRegion: null, timezone: settings.defaultTimezone, maxoReference: null, preferredTemplateId: null, internalNotes: "" }}
      />
    </>
  );
}
