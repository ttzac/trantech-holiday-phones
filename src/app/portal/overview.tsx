"use client";

import { Plus } from "lucide-react";
import { MotionConfig } from "motion/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GuidanceProvider, useGuidance } from "@/components/portal/guidance/guidance-provider";
import type { Stage } from "@/components/portal/guidance/registry";
import { MonthCalendar } from "@/components/portal/calendar/month-calendar";
import { PlanClosure, type PlanCtx, type PlanStore, type Step, type SubmitInfo } from "@/components/portal/plan/plan-closure";
import { primaryClosure, suggestedDays } from "@/components/portal/plan/plan-logic";
import { AppShell } from "@/components/portal/workspace/app-shell";
import type { PortalView } from "@/components/portal/workspace/contracts";
import { HelpView } from "@/components/portal/workspace/help-view";
import { HistoryView } from "@/components/portal/workspace/history-view";
import { RequestDetails } from "@/components/portal/workspace/request-details";
import { RequestsView } from "@/components/portal/workspace/requests-view";
import { ServiceStrip } from "@/components/portal/workspace/service-strip";
import type { GreetingCtx, GreetingTemplate } from "@/components/shared/arrangement-editors/greeting-editor";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { arrangementStatuses, monthOf } from "@/lib/portal/calendar-model";
import type { HolidayOption, TradingDay } from "@/lib/portal/presets";
import type { PortalRequestRow } from "@/lib/portal/request-types";
import { emptyDraft, type Draft } from "@/lib/portal/schema";
import { addDays } from "@/lib/time";
import { usePortalDraft } from "./use-draft";

type Submitted = { revisionNumber: number; submittedAt: string; draft: Draft } | null;

export type PortalCtx = {
  businessName: string;
  timezone: string;
  tzLabel: string;
  today: string;
  campaign: { name: string; periodStart: string; periodEnd: string; responseDeadline: string | null; holidayPhrase: string; defaultTemplateId: string | null };
  holidays: HolidayOption[];
  tradingHours: TradingDay[];
  templates: GreetingTemplate[];
  previousGreeting: { greetingText: string; campaignName: string } | null;
  locations: { id: string; name: string; timezone: string }[];
  phoneSystems: { id: string; name: string; phoneNumbers: string[]; locationId: string | null }[];
};

type Props = {
  ctx: PortalCtx;
  rows: PortalRequestRow[];
  support: { supportEmail: string; supportPhone: string; companyName: string };
  initialView: PortalView;
  now: number;
  draft: Draft;
  draftVersion: number;
  submitted: Submitted;
  reference: string;
  responseStatus: string;
  implementationStatus: string;
  clarification: string | null;
  hintsEnabled: boolean;
};

/**
 * The customer portal: a calendar overview, one "Plan a closure" journey, the customer's requests
 * and Help & support. There is exactly one way to arrange a closure (the header button), and the
 * calendar only shows. Opening or refreshing any view never changes a request.
 */
export function PortalOverview(props: Props) {
  return (
    <MotionConfig reducedMotion="user">
      <GuidanceProvider initialEnabled={props.hintsEnabled}>
        <Portal {...props} />
      </GuidanceProvider>
    </MotionConfig>
  );
}

/** A throwaway draft for the guided tour. Nothing in it is saved, and the customer's real draft is never read or changed. */
function useDemoStore(ctx: PortalCtx): PlanStore {
  const [draft, setDraft] = useState<Draft>(() => {
    const typical = suggestedDays(ctx.campaign, ctx.today);
    const first = typical?.first ?? addDays(ctx.today, 21);
    const last = typical?.last ?? addDays(first, 8);
    return {
      ...emptyDraft(),
      operation: "closed",
      callOption: "greeting_voicemail",
      greetingMode: "custom",
      greetingEdited: true,
      greetingText: `Thank you for calling ${ctx.businessName}. We're closed for the holidays and will be back soon. Please leave a message and we'll call you back.`,
      periods: [{ id: "demo", kind: "closed", label: "Holiday closure", holidayId: null, startDate: first, startTime: "00:00", endDate: addDays(last, 1), endTime: "00:00", dailyOpen: "", dailyClose: "", calls: { option: "greeting_voicemail", forwardNumber: "", instructions: "", greetingText: `Thank you for calling ${ctx.businessName}. We're closed for the holidays and will be back soon. Please leave a message and we'll call you back.` } }],
    };
  });
  return useMemo<PlanStore>(() => ({ draft, setDraft, saveState: "saved", retrySave: () => {}, beginSubmit: () => draft, finishSubmit: () => {} }), [draft]);
}

function Portal({ ctx, rows, support, initialView, now, draft: initialDraft, draftVersion, submitted: initialSubmitted, reference, responseStatus: initialResponse, implementationStatus: initialImpl, clarification }: Props) {
  const guidance = useGuidance();
  const sync = usePortalDraft(initialDraft, draftVersion);
  const demoStore = useDemoStore(ctx);
  const [view, setViewState] = useState<PortalView>(initialView);
  const [tourStage, setTourStage] = useState<Stage | null>(null);
  const [planStep, setPlanStep] = useState<Step>(1);
  const [submitted, setSubmitted] = useState<Submitted>(initialSubmitted);
  const [responseStatus, setResponseStatus] = useState(initialResponse);
  const [implementationStatus, setImplementationStatus] = useState(initialImpl);
  const [details, setDetails] = useState<{ reference: string; print: boolean } | null>(null);
  const draft = sync.draft;
  const [month, setMonth] = useState(() => {
    const next = initialDraft.periods.filter((p) => p.endDate >= ctx.today).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    if (next && next.startDate > ctx.today) return monthOf(next.startDate);
    return monthOf(!next && ctx.campaign.periodStart > ctx.today ? ctx.campaign.periodStart : ctx.today);
  });

  const setView = useCallback((v: PortalView) => {
    setViewState(v);
    const url = new URL(window.location.href);
    if (v === "calendar") url.searchParams.delete("view");
    else url.searchParams.set("view", v);
    window.history.replaceState(null, "", url);
  }, []);

  // The tour asks for a stage (a demonstration for the arrangement steps); restoring just drops it.
  const { registerStage, publishScene } = guidance;
  useEffect(() => registerStage({ enter: setTourStage, restore: () => setTourStage(null) }), [registerStage]);

  const shownView: PortalView = tourStage ? tourStage.view : view;
  const demo = tourStage?.view === "plan";
  const demoStep = tourStage?.view === "plan" ? tourStage.demoStep : undefined;
  useEffect(() => {
    publishScene({ view: shownView, planStep: shownView === "plan" ? (demoStep ?? planStep) : null, demo: Boolean(tourStage) });
  }, [shownView, planStep, demoStep, tourStage, publishScene]);

  const store = useMemo<PlanStore>(
    () => ({
      draft: sync.draft,
      setDraft: sync.setDraft,
      saveState: sync.saveState,
      retrySave: sync.retrySave,
      beginSubmit: () => {
        sync.cancelPendingSave();
        return sync.draftRef.current;
      },
      finishSubmit: (v) => {
        // eslint-disable-next-line react-hooks/immutability -- the draft hook exposes its version cursor as a ref by design
        if (typeof v === "number") sync.versionRef.current = v;
      },
    }),
    [sync],
  );

  const gctx = useMemo<GreetingCtx>(
    () => ({ businessName: ctx.businessName, timezone: ctx.timezone, holidayName: ctx.campaign.holidayPhrase || ctx.campaign.name, defaultTemplateId: ctx.campaign.defaultTemplateId, templates: ctx.templates, previousGreeting: ctx.previousGreeting, tradingHours: ctx.tradingHours, holidays: ctx.holidays }),
    [ctx],
  );
  const planCtx = useMemo<PlanCtx>(
    () => ({ businessName: ctx.businessName, timezone: ctx.timezone, today: ctx.today, campaign: ctx.campaign, holidays: ctx.holidays, locationIds: ctx.locations.map((l) => l.id), phoneSystemIds: ctx.phoneSystems.map((p) => p.id) }),
    [ctx],
  );

  const statuses = useMemo(() => arrangementStatuses(draft.periods, submitted?.draft.periods ?? null, implementationStatus, responseStatus), [draft.periods, submitted, implementationStatus, responseStatus]);
  const liveRows = useMemo(
    () => rows.map((r) => (r.current ? { ...r, implementationStatus, responseStatus, submittedAt: submitted?.submittedAt ?? r.submittedAt, revisionNumber: submitted?.revisionNumber ?? r.revisionNumber, submittedDraft: submitted?.draft ?? r.submittedDraft } : r)),
    [rows, implementationStatus, responseStatus, submitted],
  );
  const detailRow = details ? (liveRows.find((r) => r.reference === details.reference) ?? null) : null;
  useEffect(() => {
    if (detailRow && details?.print) {
      const t = setTimeout(() => window.print(), 400);
      return () => clearTimeout(t);
    }
  }, [detailRow, details?.print]);

  function onSubmitted(info: SubmitInfo) {
    setSubmitted(info);
    setImplementationStatus(info.implementationStatus);
    setResponseStatus(info.responseStatus);
    const c = primaryClosure(info.draft);
    if (c) setMonth(monthOf(c.startDate));
  }

  const titles: Record<PortalView, string> = { calendar: "Holiday phone arrangements", plan: "Plan a closure", requests: "Requests", history: "Requests", help: "Help and support" };
  const hasClosure = Boolean(primaryClosure(draft));
  const actions = shownView !== "plan" && shownView !== "help" && (
    <Button data-tour="plan-closure-button" variant="primary" size="lg" leadingIcon={<Plus aria-hidden />} onPress={() => setView("plan")}>
      {hasClosure ? "Change your closure" : "Plan a closure"}
    </Button>
  );

  return (
    <>
      <AppShell businessName={ctx.businessName} support={support} view={shownView} onViewChange={(v) => (tourStage ? undefined : setView(v))} title={titles[shownView]} subtitle={shownView === "calendar" ? "Your calendar, public holidays and requests." : undefined} actions={actions}>
        {shownView === "calendar" && (
          <div className="flex flex-col">
            {clarification && responseStatus === "amendment_requested" && (
              <Alert tone="warning" title="TranTech needs a little more detail" className="mb-6">
                <p className="whitespace-pre-line">{clarification}</p>
              </Alert>
            )}
            <ServiceStrip rows={liveRows} holidays={ctx.holidays} initialNow={now} />
            <div data-tour="closure-calendar">
              <MonthCalendar planner readOnly timezoneLabel={ctx.tzLabel} month={month} onMonthChange={setMonth} today={ctx.today} timezone={ctx.timezone} periods={draft.periods} holidays={ctx.holidays} statuses={statuses} selection={{ kind: "none" }} onSelect={noop} />
            </div>
          </div>
        )}
        {shownView === "plan" && (
          <>
            {!demo && sync.conflict && (
              <Alert tone="warning" title="This request was changed in another window" className="mx-auto mb-6 max-w-3xl" actions={<><Button variant="ghost" size="sm" onPress={sync.keepMine}>Keep what I have here</Button><Button variant="ghost" size="sm" onPress={sync.loadLatest}>Use the latest</Button></>} />
            )}
            {demo && <PlanClosure key="demo" demo forcedStep={demoStep} ctx={planCtx} gctx={gctx} store={demoStore} reference={reference} hasSubmitted={false} onSubmitted={noop} onClose={noop} />}
            {/* Stays mounted (hidden) during the tour so the customer's place and choices are exactly as they left them. */}
            <div hidden={demo}>
              <PlanClosure key="real" ctx={planCtx} gctx={gctx} store={store} reference={reference} hasSubmitted={Boolean(submitted)} onSubmitted={onSubmitted} onStep={setPlanStep} onClose={() => setView("calendar")} />
            </div>
          </>
        )}
        {shownView === "requests" && (
          <div className="pt-4">
            <RequestsView rows={liveRows} today={ctx.today} onOpen={(ref) => setDetails({ reference: ref, print: false })} />
          </div>
        )}
        {shownView === "history" && (
          <div className="pt-4">
            <HistoryView rows={liveRows} today={ctx.today} onOpen={(ref) => setDetails({ reference: ref, print: false })} onPrint={(ref) => setDetails({ reference: ref, print: true })} />
          </div>
        )}
        {shownView === "help" && <HelpView support={support} businessName={ctx.businessName} />}
      </AppShell>
      <RequestDetails row={detailRow} ctx={{ timezone: ctx.timezone, locations: ctx.locations, phoneSystems: ctx.phoneSystems, businessName: ctx.businessName }} onClose={() => setDetails(null)} />
    </>
  );
}

const noop = () => {};
