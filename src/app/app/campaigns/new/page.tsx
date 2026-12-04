import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { requireStaff } from "@/lib/auth/staff";
import { addDays, todayIn } from "@/lib/time";
import { createCampaignAction } from "../actions";
import { CampaignForm } from "../campaign-form";
import { campaignFormData } from "../data";

export const metadata: Metadata = { title: "New campaign" };

export default async function NewCampaignPage() {
  const staff = await requireStaff("operate");
  const { holidays, templates, settings } = await campaignFormData(staff);
  const today = todayIn("Australia/Brisbane");
  const year = Number(today.slice(0, 4)) + (today.slice(5) > "12-20" ? 1 : 0);
  // Sensible Christmas defaults; every value is editable.
  const start = `${year}-12-24`;
  const end = `${year + 1}-01-02`;
  const deadline = addDays(today, settings.defaultResponseDays) < start ? addDays(today, settings.defaultResponseDays) : addDays(start, -3);
  return (
    <>
      <PageHeader back={{ href: "/app/campaigns", label: "Campaigns" }} title="New campaign" description="Saved as a draft. Add clients and review before launching." />
      <Panel className="max-w-3xl">
        <CampaignForm
          action={createCampaignAction}
          submitLabel="Create draft"
          launched={false}
          holidays={holidays}
          templates={templates}
          values={{
            name: `Christmas and New Year ${year}`,
            kind: "christmas",
            periodStart: start,
            periodEnd: end,
            responseDeadline: deadline,
            invitationExpiresOn: addDays(end, 7),
            sendAt: "",
            reminderIntervalDays: settings.reminderIntervalDays,
            maxReminders: settings.maxReminders,
            introMessage: "",
            holidayPhrase: "the Christmas and New Year break",
            defaultTemplateId: "",
            holidayIds: [],
          }}
        />
      </Panel>
    </>
  );
}
