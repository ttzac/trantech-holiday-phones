import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PortalShell } from "@/components/portal/shell";
import { PORTAL_SESSION_COOKIE } from "@/lib/http";
import { loadGuidancePreference, loadPortal, resolveSession } from "@/lib/portal/service";
import { sql } from "@/lib/db";
import { loadRequestRows } from "@/lib/portal/requests";
import { timezoneLabel } from "@/lib/time";
import { PortalOverview } from "./overview";

export const metadata: Metadata = { title: "Your holiday phone arrangements" };

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view: rawView } = await searchParams;
  const initialView = rawView === "requests" || rawView === "history" || rawView === "help" || rawView === "plan" ? rawView : "calendar";
  const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
  if (!session) {
    const [support] = await sql()<{ companyName: string; supportEmail: string; supportPhone: string }[]>`
      select company_name, support_email, support_phone from app.settings where id = 1`;
    return (
      <PortalShell support={support}>
        <h1 className="text-2xl font-semibold text-fg">Open your link again to continue</h1>
        <p className="mt-3 max-w-[52ch] text-lg text-fg-secondary">
          Your session has ended, or this request is no longer open. Select the button in the email from TranTech to carry on — anything you&apos;ve already entered is saved.
        </p>
      </PortalShell>
    );
  }
  const [ctx, rows, guidance] = await Promise.all([loadPortal(session), loadRequestRows(session), loadGuidancePreference(session)]);
  return (
    <PortalOverview
      initialView={initialView}
      rows={rows}
      support={ctx.support}
      now={ctx.now}
      draft={ctx.draft}
      draftVersion={ctx.request.draftVersion}
      reference={ctx.request.reference}
      hintsEnabled={guidance.hintsEnabled}
      submitted={ctx.submitted ? { revisionNumber: ctx.submitted.revisionNumber, submittedAt: ctx.submitted.submittedAt.toISOString(), draft: ctx.submitted.draft } : null}
      responseStatus={ctx.request.responseStatus}
      implementationStatus={ctx.request.implementationStatus}
      clarification={ctx.request.clarificationMessage}
      ctx={{
        businessName: ctx.client.businessName,
        timezone: ctx.client.timezone,
        tzLabel: timezoneLabel(ctx.client.timezone),
        today: ctx.today,
        campaign: { name: ctx.campaign.name, periodStart: ctx.campaign.periodStart, periodEnd: ctx.campaign.periodEnd, responseDeadline: ctx.campaign.responseDeadline, holidayPhrase: ctx.campaign.holidayPhrase, defaultTemplateId: ctx.campaign.defaultTemplateId ?? ctx.client.preferredTemplateId },
        holidays: ctx.holidays,
        tradingHours: ctx.tradingHours,
        templates: ctx.templates,
        previousGreeting: ctx.previousGreeting,
        locations: ctx.locations,
        phoneSystems: ctx.phoneSystems,
      }}
    />
  );
}
