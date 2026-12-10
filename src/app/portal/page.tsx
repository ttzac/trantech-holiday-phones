import type { Metadata } from "next";
import { cookies } from "next/headers";
import { PortalShell } from "@/components/portal/shell";
import { PORTAL_SESSION_COOKIE } from "@/lib/http";
import { loadOnboarding, loadPortal, resolveSession } from "@/lib/portal/service";
import { sql } from "@/lib/db";
import { emailConfigured } from "@/lib/env";
import { loadRequestRows } from "@/lib/portal/requests";
import { timezoneLabel } from "@/lib/time";
import { PortalWorkspace } from "./workspace";

export const metadata: Metadata = { title: "Your holiday phone arrangements" };

export default async function PortalPage({ searchParams }: { searchParams: Promise<{ intent?: string; view?: string }> }) {
  const { intent: rawIntent, view: rawView } = await searchParams;
  const initialView = rawView === "requests" || rawView === "history" || rawView === "help" ? rawView : "calendar";
  // Which button in the invitation email they pressed. It only shapes what the page shows first.
  const intent = rawIntent === "normal" || rawIntent === "change" ? rawIntent : null;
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
  const [ctx, rows, onboarding] = await Promise.all([loadPortal(session), loadRequestRows(session), loadOnboarding(session)]);
  return (
    <PortalWorkspace
      intent={intent}
      onboarding={onboarding}
      initialView={initialView}
      rows={rows}
      support={ctx.support}
      initial={{
        draft: ctx.draft,
        version: ctx.request.draftVersion,
        now: ctx.now,
        reference: ctx.request.reference,
        responseStatus: ctx.request.responseStatus,
        implementationStatus: ctx.request.implementationStatus,
        clarification: ctx.request.clarificationMessage,
        submitted: ctx.submitted ? { revisionNumber: ctx.submitted.revisionNumber, submittedAt: ctx.submitted.submittedAt.toISOString(), draft: ctx.submitted.draft } : null,
      }}
      ctx={{
        businessName: ctx.client.businessName,
        timezone: ctx.client.timezone,
        tzLabel: timezoneLabel(ctx.client.timezone),
        today: ctx.today,
        campaign: {
          name: ctx.campaign.name,
          kind: ctx.campaign.kind,
          periodStart: ctx.campaign.periodStart,
          periodEnd: ctx.campaign.periodEnd,
          responseDeadline: ctx.campaign.responseDeadline,
          introMessage: ctx.campaign.introMessage,
          holidayPhrase: ctx.campaign.holidayPhrase,
          defaultTemplateId: ctx.campaign.defaultTemplateId ?? ctx.client.preferredTemplateId,
        },
        locations: ctx.locations,
        phoneSystems: ctx.phoneSystems,
        holidays: ctx.holidays,
        templates: ctx.templates,
        previousGreeting: ctx.previousGreeting,
        tradingHours: ctx.tradingHours,
        emailEnabled: emailConfigured(),
        confirmEmail: ctx.confirmEmail,
      }}
    />
  );
}
