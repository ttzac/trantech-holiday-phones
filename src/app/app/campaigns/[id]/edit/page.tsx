import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { requireStaff } from "@/lib/auth/staff";
import { getCampaign } from "@/lib/staff/campaigns";
import { updateCampaignAction } from "../../actions";
import { CampaignForm } from "../../campaign-form";
import { campaignFormData } from "../../data";

export const metadata: Metadata = { title: "Edit campaign" };

function brisbaneLocal(d: Date | null) {
  if (!d) return "";
  const s = new Date(d.getTime() + 10 * 3600_000).toISOString();
  return s.slice(0, 16);
}

export default async function EditCampaignPage({ params, searchParams }: PageProps<"/app/campaigns/[id]/edit">) {
  const { id } = await params;
  const staff = await requireStaff("operate");
  const data = await getCampaign(staff, id);
  if (!data) notFound();
  const { holidays, templates } = await campaignFormData(staff);
  const c = data.campaign;
  const duplicated = (await searchParams).duplicated === "1";
  return (
    <>
      <PageHeader back={{ href: `/app/campaigns/${id}`, label: c.name }} title="Edit campaign" />
      {duplicated && (
        <Alert tone="info" className="mb-4 max-w-3xl" title="Copied from last time">
          Dates moved forward one year and the same clients were added. No links, statuses or deadlines were carried over. Check every date before launching.
        </Alert>
      )}
      <Panel className="max-w-3xl">
        <CampaignForm
          action={updateCampaignAction}
          submitLabel="Save changes"
          launched={c.status !== "draft" && c.status !== "scheduled"}
          holidays={holidays}
          templates={templates}
          values={{
            id: c.id,
            name: c.name,
            kind: c.kind,
            periodStart: c.periodStart,
            periodEnd: c.periodEnd,
            responseDeadline: c.responseDeadline ?? "",
            invitationExpiresOn: new Date(c.invitationExpiresAt.getTime() + 10 * 3600_000).toISOString().slice(0, 10),
            sendAt: brisbaneLocal(c.sendAt),
            reminderIntervalDays: c.reminderIntervalDays,
            maxReminders: c.maxReminders,
            introMessage: c.introMessage,
            holidayPhrase: c.holidayPhrase,
            defaultTemplateId: c.defaultTemplateId ?? "",
            holidayIds: data.holidays.map((h) => h.id),
          }}
        />
      </Panel>
    </>
  );
}
