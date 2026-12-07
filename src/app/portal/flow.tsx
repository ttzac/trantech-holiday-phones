"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, CloudOff, DoorClosed, DoorOpen, Clock, CalendarRange, LoaderCircle, MessageSquareText, Mic, PhoneForwarded, PhoneIncoming, PhoneOff, PenLine, Plus, Sparkles, Voicemail, History, Wand2, Smartphone, Lightbulb, Settings2, Layers, PhoneCall, ListChecks, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { RequestSummary } from "@/components/portal/summary";
import { OverlapDialog } from "./overlap-dialog";
import { PeriodEditor } from "./period-editor";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { StepIndicator } from "@/components/ui/step-indicator";
import { Textarea } from "@/components/ui/textarea";
import { GreetingAudioInput, portalAudioUrl } from "./greeting-audio";
import { greetingVarsFromDraft, renderTemplate } from "@/lib/greeting";
import { IMPLEMENTATION_STATUS } from "@/lib/labels";
import { checkForwardingNumber } from "@/lib/phone";
import { findOverlap, overlappingIds } from "@/lib/portal/overlap";
import { holidayPeriod, shutdownPeriod, type HolidayOption, type TradingDay } from "@/lib/portal/presets";
import { CALL_OPTION_LABELS, needsGreeting, validateForSubmit, type CallOption, type Draft, type Period, type ValidationIssue } from "@/lib/portal/schema";
import { addDays, formatDate, formatInstant, formatShortDate, timezoneAbbreviation, timezoneLabel } from "@/lib/time";
import { cx } from "@/utils/cx";

type Template = { id: string; name: string; callOption: string; body: string; isDefault: boolean };
type Ctx = {
  businessName: string;
  timezone: string;
  today: string;
  campaign: { name: string; kind: string; periodStart: string; periodEnd: string; responseDeadline: string | null; introMessage: string; holidayPhrase: string; defaultTemplateId: string | null };
  locations: { id: string; name: string; timezone: string }[];
  phoneSystems: { id: string; name: string; phoneNumbers: string[]; locationId: string | null }[];
  holidays: HolidayOption[];
  templates: Template[];
  previousGreeting: { greetingText: string; campaignName: string } | null;
  tradingHours: TradingDay[];
  emailEnabled: boolean;
  /** The verified contact's address: where confirmations go. */
  confirmEmail: string | null;
};
type Initial = {
  draft: Draft;
  version: number;
  reference: string;
  responseStatus: string;
  implementationStatus: string;
  clarification: string | null;
  submitted: { revisionNumber: number; submittedAt: string; draft: Draft } | null;
};
type SaveState = "idle" | "saving" | "saved" | "error" | "offline" | "conflict";
type Step = 1 | 2 | 3 | 4;

const STEP_TITLES: Record<Step, string> = { 1: "Opening hours", 2: "Incoming calls", 3: "Greeting", 4: "Review and send" };
const newId = () => crypto.randomUUID();

export function PortalFlow({ initial, ctx, intent = null }: { initial: Initial; ctx: Ctx; intent?: "normal" | "change" | null }) {
  const router = useRouter();
  const hasSubmitted = Boolean(initial.submitted);
  const [mode, setMode] = useState<"edit" | "status" | "done">(hasSubmitted ? "status" : "edit");
  // "No changes" from the email opens straight on the confirm step. It is only shown, not saved or sent, until they press the button.
  const confirmingNoChange = intent === "normal" && !hasSubmitted && !initial.draft.operation;
  const [draft, setDraftState] = useState<Draft>(() => {
    const base = { ...initial.draft, step: hasSubmitted ? 1 : initial.draft.step };
    return confirmingNoChange ? { ...base, operation: "normal", step: 4 } : base;
  });
  const [submitted, setSubmitted] = useState(initial.submitted);
  const [reference] = useState(initial.reference);
  const [statusKey, setStatusKey] = useState(initial.implementationStatus);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [conflict, setConflict] = useState<{ version: number; draft: Draft } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [doneInfo, setDoneInfo] = useState<{ submittedAt: string; revisionNumber: number } | null>(null);
  const [overlapOpen, setOverlapOpen] = useState(false);

  const versionRef = useRef(initial.version);
  const dirtyRef = useRef(false);
  const inFlightRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef(draft);
  const idemRef = useRef<string>(newId());
  const headingRef = useRef<HTMLHeadingElement>(null);

  const step = draft.step as Step;
  const changing = draft.operation !== null && draft.operation !== "normal";
  const steps: Step[] = !draft.operation || draft.operation === "normal" ? [1, 4] : needsGreeting(draft.callOption ?? undefined) || !draft.callOption ? [1, 2, 3, 4] : [1, 2, 4];
  const stepIndex = Math.max(0, steps.indexOf(step));

  // ── autosave ───────────────────────────────────────────────────────────────
  async function save(): Promise<void> {
    if (inFlightRef.current) {
      dirtyRef.current = true;
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSaveState("offline");
      return;
    }
    inFlightRef.current = true;
    dirtyRef.current = false;
    setSaveState("saving");
    try {
      const res = await fetch("/api/portal/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: draftRef.current, baseVersion: versionRef.current }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && body.reason === "conflict") {
        setConflict({ version: body.version, draft: body.draft });
        setSaveState("conflict");
      } else if (res.status === 401) {
        setSaveState("error");
        router.refresh();
      } else if (!res.ok) {
        setSaveState("error");
      } else {
        versionRef.current = body.version;
        setSaveState("saved");
      }
    } catch {
      setSaveState(navigator.onLine ? "error" : "offline");
    } finally {
      inFlightRef.current = false;
      if (dirtyRef.current) void save();
    }
  }

  function setDraft(update: (d: Draft) => Draft) {
      setDraftState((prev) => {
        const next = update(prev);
        draftRef.current = next;
        return next;
      });
      if (conflict) return;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void save();
      }, 700);
      setSaveState((s) => (s === "saved" || s === "idle" ? "idle" : s));
  }

  const onOnline = useEffectEvent(() => {
    if (saveState === "offline" || saveState === "error") void save();
  });
  const onBeforeUnload = useEffectEvent((e: BeforeUnloadEvent) => {
    // Warn only when answers might not be saved yet.
    if (inFlightRef.current || timerRef.current || saveState === "error" || saveState === "offline") e.preventDefault();
  });
  useEffect(() => {
    const online = () => onOnline();
    const beforeUnload = (e: BeforeUnloadEvent) => onBeforeUnload(e);
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);

  // Retry failed saves with a gentle backoff.
  const retrySave = useEffectEvent(() => void save());
  useEffect(() => {
    if (saveState !== "error") return;
    const t = setTimeout(() => retrySave(), 5000);
    return () => clearTimeout(t);
  }, [saveState]);

  // ── greeting template tracking ────────────────────────────────────────────
  const vars = useMemo(() => greetingVarsFromDraft(draft, { businessName: ctx.businessName, holidayName: ctx.campaign.holidayPhrase || ctx.campaign.name }), [draft, ctx]);
  const templatesForOption = useMemo(() => ctx.templates.filter((t) => t.callOption === draft.callOption || t.callOption === "any"), [ctx.templates, draft.callOption]);
  const activeTemplate = useMemo(() => {
    const chosen = ctx.templates.find((t) => t.id === draft.templateId && (t.callOption === draft.callOption || t.callOption === "any"));
    return chosen ?? templatesForOption.find((t) => t.id === ctx.campaign.defaultTemplateId) ?? templatesForOption.find((t) => t.isDefault) ?? templatesForOption[0] ?? null;
  }, [ctx, draft.templateId, draft.callOption, templatesForOption]);
  const renderedTemplate = activeTemplate ? renderTemplate(activeTemplate.body, vars) : "";

  useEffect(() => {
    if (mode !== "edit" || draft.greetingMode !== "template" || draft.greetingEdited || !activeTemplate) return;
    if (draft.greetingText !== renderedTemplate || draft.templateId !== activeTemplate.id) {
      // Derived from the client's own answers, so it is not itself a reason to autosave;
      // it is saved along with their next change.
      setDraftState((d) => {
        const next = { ...d, greetingText: renderedTemplate, templateId: activeTemplate.id };
        draftRef.current = next;
        return next;
      });
    }
  }, [mode, draft.greetingMode, draft.greetingEdited, draft.greetingText, draft.templateId, renderedTemplate, activeTemplate]);

  // ── navigation ─────────────────────────────────────────────────────────────
  const validationCtx = useMemo(
    () => ({
      timezone: ctx.timezone,
      campaignStart: ctx.campaign.periodStart,
      campaignEnd: ctx.campaign.periodEnd,
      today: ctx.today,
      allowedLocationIds: ctx.locations.map((l) => l.id),
      allowedPhoneSystemIds: ctx.phoneSystems.map((p) => p.id),
    }),
    [ctx],
  );

  function goTo(next: Step) {
    setIssues([]);
    setSubmitError(null);
    setDraft((d) => ({ ...d, step: next }));
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
      headingRef.current?.focus({ preventScroll: true });
    });
  }

  function next() {
    const found = validateForSubmit(draft, validationCtx).issues.filter((i) => i.step === step && i.step !== 4);
    if (found.length) {
      setIssues(found);
      if (step === 1 && findOverlap(draft.periods, ctx.timezone)) setOverlapOpen(true);
      else requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid='true'], [data-issue]")?.focus());
      return;
    }
    goTo(steps[stepIndex + 1] ?? 4);
  }

  async function submit() {
    if (submitting) return;
    const { issues: found } = validateForSubmit(draft, validationCtx);
    if (found.length) {
      setIssues(found);
      const firstStep = Math.min(...found.map((i) => i.step)) as Step;
      if (firstStep !== 4) goTo(firstStep);
      setIssues(found);
      if (firstStep === 1 && findOverlap(draft.periods, ctx.timezone)) setOverlapOpen(true);
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/portal/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: draftRef.current, idempotencyKey: idemRef.current }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) {
        if (typeof body.draftVersion === "number") versionRef.current = body.draftVersion;
        setSubmitted({ revisionNumber: body.revisionNumber, submittedAt: body.submittedAt, draft: draftRef.current });
        setDoneInfo({ submittedAt: body.submittedAt, revisionNumber: body.revisionNumber });
        setStatusKey("awaiting_review");
        setMode("done");
        idemRef.current = newId();
        setSaveState("idle");
        window.scrollTo({ top: 0 });
        return;
      }
      if (res.status === 422 && Array.isArray(body.issues)) {
        setIssues(body.issues);
        const firstStep = Math.min(...body.issues.map((i: ValidationIssue) => i.step)) as Step;
        if (firstStep && firstStep !== 4) goTo(firstStep);
        setIssues(body.issues);
      } else if (body.reason === "unchanged") {
        setSubmitError("Nothing has changed since your last submission.");
      } else if (res.status === 401) {
        setSubmitError("Your session has ended. Open the link from your email again — your answers are saved.");
      } else {
        setSubmitError("We couldn't send your request. Nothing was lost — check your connection and press Send again.");
      }
    } catch {
      setSubmitError("We couldn't reach TranTech. Nothing was lost — check your connection and press Send again.");
    } finally {
      setSubmitting(false);
    }
  }

  // Once errors are showing, each one disappears as soon as it's fixed (new ones only appear on Continue).
  const shownIssues = useMemo(() => {
    if (issues.length === 0 || step === 4) return issues;
    const still = new Set(validateForSubmit(draft, validationCtx).issues.map((i) => `${i.path}|${i.message}`));
    return issues.filter((i) => still.has(`${i.path}|${i.message}`));
  }, [issues, draft, validationCtx, step]);
  const issueFor = (path: string) => shownIssues.find((i) => i.path === path)?.message ?? null;
  const issueStartsWith = (prefix: string) => shownIssues.filter((i) => i.path.startsWith(prefix));

  // ── status & confirmation screens ─────────────────────────────────────────
  if (mode === "done" || mode === "status") {
    const status = IMPLEMENTATION_STATUS[statusKey] ?? IMPLEMENTATION_STATUS.awaiting_review;
    const shown = submitted?.draft ?? draft;
    return (
      <div className="flex flex-col gap-section">
        <div>
          {mode === "done" ? (
            <>
              <div className="mb-4 flex size-10 items-center justify-center rounded-full bg-success-soft text-success">
                <Check size={20} strokeWidth={2} aria-hidden />
              </div>
              <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-fg outline-none sm:text-3xl">
                {doneInfo && doneInfo.revisionNumber > 1 ? "Your changes have been sent" : "Thanks — we've got it"}
              </h1>
              <p className="mt-item max-w-[54ch] text-lg text-fg-secondary">
                We haven&apos;t changed your phone system yet. A TranTech technician will review your request, set it up and let you know once it&apos;s been checked.
              </p>
            </>
          ) : (
            <>
              <p className="text-base font-medium text-fg-secondary">{ctx.campaign.name}</p>
              <h1 ref={headingRef} tabIndex={-1} className="mt-1 text-2xl font-semibold text-fg outline-none sm:text-3xl">
                Your request
              </h1>
            </>
          )}
        </div>

        {initial.responseStatus === "amendment_requested" && initial.clarification && mode === "status" && (
          <Alert tone="warning" title="TranTech needs a little more detail">
            <p className="whitespace-pre-line">{initial.clarification}</p>
            <p className="mt-2">Select “Make a change” below to update your request.</p>
          </Alert>
        )}

        <dl className="grid grid-cols-2 gap-item sm:grid-cols-3">
          <div className="flex flex-col gap-related">
            <dt className="text-sm text-fg-muted">Reference</dt>
            <dd className="tabular font-mono text-base font-medium text-fg">{reference}</dd>
          </div>
          <div className="flex flex-col gap-related">
            <dt className="text-sm text-fg-muted">Sent</dt>
            <dd className="text-base text-fg">{submitted ? formatInstant(submitted.submittedAt, ctx.timezone) : "—"}</dd>
          </div>
          <div className="col-span-2 flex flex-col gap-related sm:col-span-1">
            <dt className="text-sm text-fg-muted">Status</dt>
            <dd className="text-base text-fg">{status.clientLabel}</dd>
          </div>
        </dl>

        <Panel>
          <RequestSummary draft={shown} ctx={ctx} audioSrc={shown.greetingAudio ? portalAudioUrl(shown.greetingAudio.id) : undefined} />
        </Panel>

        {mode === "done" && (
          <ol className="flex flex-col gap-item text-base text-fg-secondary">
            {[
              ctx.emailEnabled ? `We're sending a copy to ${ctx.confirmEmail || shown.contactEmail || "you"}.` : `Keep your reference. We'll confirm with you at ${ctx.confirmEmail || shown.contactEmail || "your contact details"}.`,
              "A technician reviews it and sets it up in your phone system.",
              "We let you know when it's been set up and checked.",
            ].map((t, i) => (
              <li key={i} className="flex gap-3">
                <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-fg-secondary">{i + 1}</span>
                <span className="pt-0.5">{t}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-col gap-item">
          <div className="flex flex-col gap-item sm:flex-row">
            <Button
              variant="secondary"
              size="lg"
              className="w-full sm:w-auto"
              onPress={() => {
                setDraftState({ ...(submitted?.draft ?? draft), step: 1 });
                draftRef.current = { ...(submitted?.draft ?? draft), step: 1 };
                setMode("edit");
              }}
            >
              Make a change
            </Button>
          </div>
          <p className="text-sm text-fg-muted">Changes go back to our team for review before anything is updated.</p>
        </div>
      </div>
    );
  }

  // ── editing screens ────────────────────────────────────────────────────────
  return (
    <div>
      <div className="mb-group flex flex-col gap-item">
        <div>
          <div className="flex items-start justify-between gap-4">
            <p className="text-base font-medium text-fg-secondary">{ctx.campaign.name}</p>
            <SaveIndicator state={saveState} />
          </div>
          <h1 ref={headingRef} tabIndex={-1} className="mt-1 text-2xl font-semibold text-fg outline-none sm:text-3xl">
            {STEP_TITLES[step]}
          </h1>
        </div>
        <nav aria-label="Progress">
          <span className="sr-only">
            Step {stepIndex + 1} of {steps.length}
          </span>
          <StepIndicator steps={steps.map((s) => ({ label: STEP_TITLES[s] }))} current={stepIndex} />
        </nav>
        {hasSubmitted && (
          <p className="text-sm text-fg-muted">
            You&apos;re changing request {reference}. Nothing changes until you send it again.{" "}
            <LinkButton size="sm" onPress={() => setMode("status")}>
              Cancel
            </LinkButton>
          </p>
        )}
      </div>

      {conflict && (
        <Alert
          tone="warning"
          title="This request was changed in another window"
          className="mb-6"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onPress={() => {
                versionRef.current = conflict.version;
                draftRef.current = conflict.draft;
                setDraftState(conflict.draft);
                setConflict(null);
                setSaveState("saved");
              }}
            >
              Load latest version
            </Button>
          }
        >
          <p>To avoid overwriting newer answers, load the latest version before continuing.</p>
        </Alert>
      )}

      <div key={step}>
        {step === 1 && <StepHours draft={draft} setDraft={setDraft} ctx={ctx} issueFor={issueFor} issueStartsWith={issueStartsWith} onFixOverlap={() => setOverlapOpen(true)} />}
        {step === 2 && <StepCalls draft={draft} setDraft={setDraft} issueFor={issueFor} />}
        {step === 3 && (
          <StepGreeting
            draft={draft}
            setDraft={setDraft}
            ctx={ctx}
            templates={templatesForOption}
            activeTemplateId={activeTemplate?.id ?? null}
            renderedTemplate={renderedTemplate}
            vars={vars}
            issueFor={issueFor}
          />
        )}
        {step === 4 && (
          <StepReview draft={draft} setDraft={setDraft} ctx={ctx} onEdit={goTo} changing={changing} />
        )}
      </div>

      {shownIssues.length > 0 && step !== 4 && (
        <p role="alert" data-issue tabIndex={-1} className="mt-6 flex items-center gap-2 text-base font-medium text-error-text outline-none">
          <CircleAlert size={16} strokeWidth={1.75} aria-hidden /> {shownIssues.length === 1 ? shownIssues[0].message : `Check the ${shownIssues.length} highlighted answers.`}
        </p>
      )}
      {submitError && <Alert tone="error" title={submitError} className="mt-6" />}

      <OverlapDialog isOpen={overlapOpen && step === 1} onOpenChange={setOverlapOpen} periods={draft.periods} timezone={ctx.timezone} onApply={(periods) => setDraft((d) => ({ ...d, periods }))} />

      <div className="mt-section flex flex-col-reverse gap-item sm:flex-row sm:items-center sm:justify-between">
        {stepIndex > 0 ? (
          <Button variant="ghost" size="lg" className="w-full sm:w-auto" leadingIcon={<ArrowLeft aria-hidden />} onPress={() => goTo(steps[stepIndex - 1])}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {step === 4 ? (
          <Button variant="primary" size="lg" className="w-full sm:w-auto" isDisabled={submitting || Boolean(conflict)} onPress={submit} leadingIcon={submitting ? <LoaderCircle className="animate-spin" aria-hidden /> : undefined}>
            {submitting ? "Sending…" : hasSubmitted ? "Send changes to TranTech" : draft.operation === "normal" ? "Confirm: no changes needed" : "Send to TranTech"}
          </Button>
        ) : (
          <Button variant="primary" size="lg" className="w-full sm:w-auto" onPress={next} isDisabled={Boolean(conflict)} trailingIcon={<ArrowRight aria-hidden />}>
            Continue
          </Button>
        )}
      </div>
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  const map: Record<SaveState, { text: string; icon: ReactNode; cls: string } | null> = {
    idle: null,
    saving: { text: "Saving…", icon: <LoaderCircle size={14} className="animate-spin" aria-hidden />, cls: "text-fg-muted" },
    saved: { text: "Saved", icon: <Check size={14} strokeWidth={2} aria-hidden />, cls: "text-fg-muted" },
    error: { text: "Not saved — retrying", icon: <CircleAlert size={14} strokeWidth={1.75} aria-hidden />, cls: "text-error-text" },
    offline: { text: "Offline — will save when you reconnect", icon: <CloudOff size={14} strokeWidth={1.75} aria-hidden />, cls: "text-warning-text" },
    conflict: { text: "Changed elsewhere", icon: <CircleAlert size={14} strokeWidth={1.75} aria-hidden />, cls: "text-warning-text" },
  };
  const m = map[state];
  return (
    <p aria-live="polite" className={cx("flex min-h-5 items-center gap-1.5 text-sm", m?.cls)}>
      {m?.icon}
      {m?.text}
    </p>
  );
}

type SetDraft = (u: (d: Draft) => Draft) => void;

/** A question heading that labels the choice group or fieldset beneath it. */
function Question({ title, hint, error, icon, children }: { title: string; hint?: string; error?: string | null; icon?: ReactNode; children: (labelledBy: string) => ReactNode }) {
  const id = useId();
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        {icon && <span aria-hidden className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text [&_svg]:size-[18px]">{icon}</span>}
        <div>
          <h2 id={id} className="text-xl font-semibold text-fg">
            {title}
          </h2>
          {hint && <p className="mt-1 text-base text-fg-secondary">{hint}</p>}
        </div>
      </div>
      {children(id)}
      {error && <p className="text-sm font-medium text-error-text">{error}</p>}
    </section>
  );
}

function StepHours({ draft, setDraft, ctx, issueFor, issueStartsWith, onFixOverlap }: { draft: Draft; setDraft: SetDraft; ctx: Ctx; issueFor: (p: string) => string | null; issueStartsWith: (p: string) => ValidationIssue[]; onFixOverlap: () => void }) {
  const tz = `${timezoneLabel(ctx.timezone)} time (${timezoneAbbreviation(ctx.timezone, new Date(`${ctx.campaign.periodStart}T12:00:00Z`))})`;
  const setOperation = (operation: Draft["operation"]) =>
    setDraft((d) => {
      let periods = d.periods;
      if ((operation === "closed" || operation === "custom") && periods.length === 0 && ctx.campaign.periodStart) {
        periods = [shutdownPeriod(ctx.campaign.periodStart, ctx.campaign.periodEnd, ctx.tradingHours, ctx.holidays, "", newId)];
      }
      if (operation === "reduced" && periods.every((p) => p.kind === "closed")) {
        periods = [reducedPeriod(ctx.campaign.periodStart, ctx.campaign.periodEnd)];
      }
      return { ...d, operation, periods };
    });
  const updatePeriod = (id: string, patch: Partial<Period>) => setDraft((d) => ({ ...d, periods: d.periods.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const removePeriod = (id: string) => setDraft((d) => ({ ...d, periods: d.periods.filter((p) => p.id !== id) }));
  const addPeriod = (p: Period) => {
    setDraft((d) => ({ ...d, periods: [...d.periods, p] }));
    // Adding a range is a finished choice, so offer the fix straight away if it clashes.
    if (findOverlap([...draft.periods, p], ctx.timezone)) onFixOverlap();
  };
  const clashing = useMemo(() => overlappingIds(draft.periods, ctx.timezone), [draft.periods, ctx.timezone]);
  const addedHolidayIds = new Set(draft.periods.map((p) => p.holidayId).filter(Boolean));
  const upcoming = ctx.holidays.filter((h) => h.holidayDate >= ctx.today);
  const multiSite = ctx.locations.length + ctx.phoneSystems.length > 1;
  const holidayMarks = useMemo(() => Object.fromEntries(ctx.holidays.map((h) => [h.holidayDate, h.regionalNote ? `${h.name} (${h.regionalNote})` : h.name])), [ctx.holidays]);

  return (
    <div className="flex flex-col gap-section">
      <Question icon={<DoorOpen aria-hidden />} title={`How will ${ctx.businessName} be operating?`} error={issueFor("operation")}>
        {(labelledBy) => (
          <ChoiceCardGroup aria-labelledby={labelledBy} value={draft.operation ?? null} onChange={(v) => setOperation(v as Draft["operation"])} isInvalid={Boolean(issueFor("operation"))}>
            <ChoiceCard icon={<DoorOpen aria-hidden />} value="normal" title="Open as normal" description="No changes to your phones." />
            <ChoiceCard icon={<DoorClosed aria-hidden />} value="closed" title="Closed" description="For one or more days, such as a Christmas shutdown." />
            <ChoiceCard icon={<Clock aria-hidden />} value="reduced" title="Open with reduced hours" description="Shorter hours on some days." />
            <ChoiceCard icon={<Layers aria-hidden />} value="custom" title="A mix of both" description="Closed some days, shorter hours on others." />
          </ChoiceCardGroup>
        )}
      </Question>

      {draft.operation && draft.operation !== "normal" && (
        <>
          <section>
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="flex items-center gap-3 text-xl font-semibold text-fg"><span aria-hidden className="flex size-9 items-center justify-center rounded-[10px] bg-accent-soft text-accent-text"><CalendarRange className="size-[18px]" /></span>Your dates</h2>
              <p className="text-sm text-fg-muted">Times are {tz}</p>
            </div>
            <div className="space-y-4">
              {draft.periods.map((p, i) => (
                <PeriodEditor key={p.id} period={p} index={i} timezone={ctx.timezone} today={ctx.today} marks={holidayMarks} onChange={(patch) => updatePeriod(p.id, patch)} onRemove={() => removePeriod(p.id)} issues={issueStartsWith(`periods.${i}`)} overlaps={clashing.has(p.id)} />
              ))}
              {draft.periods.length === 0 && <p className="rounded-md border border-dashed border-line-strong px-4 py-6 text-center text-base text-fg-muted">No dates added yet.</p>}
            </div>
            {clashing.size > 0 ? (
              <Alert
                tone={issueFor("periods") ? "error" : "warning"}
                className="mt-4"
                title="Some of these dates overlap"
                actions={
                  <Button variant="secondary" size="sm" onPress={onFixOverlap}>
                    Fix it for me
                  </Button>
                }
              >
                Each day can only be covered once. We can sort it out in one click.
              </Alert>
            ) : (
              issueFor("periods") && <p className="mt-2 text-sm font-medium text-error-text">{issueFor("periods")}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-3">
              <Button variant="secondary" size="md" leadingIcon={<Plus aria-hidden />} onPress={() => addPeriod(closedPeriod(ctx.campaign.periodStart))}>
                Add closed dates
              </Button>
              <Button variant="secondary" size="md" leadingIcon={<Plus aria-hidden />} onPress={() => addPeriod(reducedPeriod(ctx.campaign.periodStart, ctx.campaign.periodStart))}>
                Add reduced hours
              </Button>
            </div>
          </section>

          {upcoming.length > 0 && (
            <Panel title="Public holidays near these dates" description={`Add any you're closed for. We've matched these to ${ctx.businessName}'s location.`} flush>
              <ul className="divide-y divide-line-subtle">
                {upcoming.slice(0, 10).map((h) => {
                  const added = addedHolidayIds.has(h.id);
                  return (
                    <li key={h.id} className="flex items-center justify-between gap-4 px-5 py-4">
                      <div className="min-w-0">
                        <p className="text-base font-medium text-fg">{h.name}</p>
                        <p className="text-sm text-fg-muted">
                          {formatDate(h.holidayDate, { year: false })}
                          {h.partDayStart ? ` · from ${h.partDayStart.slice(0, 5) === "18:00" ? "6 pm" : h.partDayStart.slice(0, 5) === "19:00" ? "7 pm" : h.partDayStart.slice(0, 5)}` : ""}
                          {h.regionalNote ? ` · ${h.regionalNote}` : ""}
                        </p>
                      </div>
                      <Button variant={added ? "ghost" : "secondary"} size="sm" isDisabled={added} leadingIcon={added ? <Check aria-hidden /> : undefined} onPress={() => addPeriod(holidayPeriod(h, newId))}>
                        {added ? "Added" : "Add"}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          {draft.operation === "custom" && (
            <Textarea
              label="Anything else about your hours? (optional)"
              description="For example: “Open 9–12 on weekdays between Christmas and New Year, closed on public holidays.”"
              errorMessage={issueFor("customHours") ?? undefined}
              value={draft.customHours}
              onChange={(v) => setDraft((d) => ({ ...d, customHours: v }))}
            />
          )}

          {multiSite && (
            <Question icon={<Smartphone aria-hidden />} title="Which phones does this apply to?" error={issueFor("scope")}>
              {(labelledBy) => (
                <>
                  <ChoiceCardGroup aria-labelledby={labelledBy} value={draft.scope.mode} onChange={(v) => setDraft((d) => ({ ...d, scope: { ...d.scope, mode: v as "all" | "selected" } }))}>
                    <ChoiceCard icon={<Layers aria-hidden />} value="all" title="All of them" />
                    <ChoiceCard icon={<ListChecks aria-hidden />} value="selected" title="Only some" />
                  </ChoiceCardGroup>
                  {draft.scope.mode === "selected" && (
                    <div className="grid gap-3">
                      {ctx.locations.map((l) => (
                        <ScopeCheck key={l.id} label={l.name} hint="Location" checked={draft.scope.locationIds.includes(l.id)} onChange={(on) => setDraft((d) => ({ ...d, scope: { ...d.scope, locationIds: on ? [...d.scope.locationIds, l.id] : d.scope.locationIds.filter((x) => x !== l.id) } }))} />
                      ))}
                      {ctx.phoneSystems.map((p) => (
                        <ScopeCheck key={p.id} label={p.name} hint={p.phoneNumbers.join(", ") || "Phone system"} checked={draft.scope.phoneSystemIds.includes(p.id)} onChange={(on) => setDraft((d) => ({ ...d, scope: { ...d.scope, phoneSystemIds: on ? [...d.scope.phoneSystemIds, p.id] : d.scope.phoneSystemIds.filter((x) => x !== p.id) } }))} />
                      ))}
                    </div>
                  )}
                </>
              )}
            </Question>
          )}
        </>
      )}

      {draft.operation === "normal" && (
        <Alert tone="info" title={`Great — we'll note that ${ctx.businessName} is open as normal and leave your phones as they are.`}>
          Continue to confirm your details.
        </Alert>
      )}
    </div>
  );
}

function closedPeriod(start: string): Period {
  // Closes at the end of the day and reopens the next morning, so a new range is valid as soon as it's added.
  return { id: newId(), kind: "closed", label: "", holidayId: null, startDate: start, startTime: "17:00", endDate: start ? addDays(start, 1) : start, endTime: "08:30", dailyOpen: "", dailyClose: "" };
}
function reducedPeriod(start: string, end: string): Period {
  return { id: newId(), kind: "reduced_hours", label: "", holidayId: null, startDate: start, startTime: "", endDate: end, endTime: "", dailyOpen: "09:00", dailyClose: "13:00" };
}

function ScopeCheck({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <Checkbox isSelected={checked} onChange={onChange} className="items-start rounded-md bg-surface p-4 ring-1 ring-inset ring-line [&>span:first-child]:mt-0.5">
      <span className="flex flex-col">
        <span className="text-base font-medium text-fg">{label}</span>
        <span className="text-sm text-fg-secondary">{hint}</span>
      </span>
    </Checkbox>
  );
}

const CALL_DESCRIPTIONS: Partial<Record<CallOption, string>> = {
  greeting_voicemail: "Callers hear your message, then can leave a voicemail.",
  greeting_only: "Callers hear your message. No voicemail.",
  forward: "Calls go to a mobile or another office.",
  message_disconnect: "Callers hear your message, then the call ends.",
  existing: "Same as we set up for you last time.",
  custom: "Tell us what you need.",
  recommend: "We'll suggest what works best and confirm with you.",
};

const CALL_ICONS: Record<CallOption, ReactNode> = {
  greeting_voicemail: <Voicemail aria-hidden />,
  greeting_only: <Mic aria-hidden />,
  forward: <PhoneForwarded aria-hidden />,
  message_disconnect: <PhoneOff aria-hidden />,
  existing: <History aria-hidden />,
  recommend: <Lightbulb aria-hidden />,
  custom: <Settings2 aria-hidden />,
};

function StepCalls({ draft, setDraft, issueFor }: { draft: Draft; setDraft: SetDraft; issueFor: (p: string) => string | null }) {
  const forward = draft.forwardNumber.trim() ? checkForwardingNumber(draft.forwardNumber) : null;
  const options: CallOption[] = ["greeting_voicemail", "greeting_only", "forward", "message_disconnect", "existing", "recommend", "custom"];
  return (
    <div className="flex flex-col gap-section">
      <Question icon={<PhoneIncoming aria-hidden />} title="When someone calls while you're closed…" error={issueFor("callOption")}>
        {(labelledBy) => (
          <ChoiceCardGroup
            aria-labelledby={labelledBy}
            value={draft.callOption ?? null}
            isInvalid={Boolean(issueFor("callOption"))}
            onChange={(v) => {
              const o = v as CallOption;
              setDraft((d) => ({ ...d, callOption: o, greetingEdited: d.callOption === o ? d.greetingEdited : false, greetingMode: d.greetingMode === "custom" && d.callOption !== o ? "template" : d.greetingMode }));
            }}
          >
            {options.map((o) => (
              <ChoiceCard key={o} icon={CALL_ICONS[o]} value={o} title={CALL_OPTION_LABELS[o]} description={CALL_DESCRIPTIONS[o]} />
            ))}
          </ChoiceCardGroup>
        )}
      </Question>

      {draft.callOption === "forward" && (
        <div className="flex flex-col gap-3">
          <Input
            icon={<PhoneForwarded aria-hidden />}
            label="Forward calls to"
            className="max-w-sm"
            inputMode="tel"
            autoComplete="tel"
            value={draft.forwardNumber}
            onChange={(v) => setDraft((d) => ({ ...d, forwardNumber: v }))}
            isInvalid={Boolean(issueFor("forwardNumber")) || (forward !== null && !forward.ok)}
            errorMessage={issueFor("forwardNumber") ?? (forward && !forward.ok ? forward.error : undefined)}
            description={forward?.ok ? `${forward.kind}: ${forward.display}` : "An Australian mobile or landline, e.g. 0412 345 678"}
          />
          {forward?.ok && forward.risk === "review" && <p className="text-sm font-medium text-warning-text">{forward.reason}. We&apos;ll check this with you before switching it on.</p>}
          <p className="text-sm text-fg-muted">For your security, we&apos;ll confirm this number with you on a contact number we already hold before turning forwarding on.</p>
        </div>
      )}

      {(draft.callOption === "custom" || draft.callOption === "existing" || draft.callOption === "recommend") && (
        <Textarea
          label={draft.callOption === "custom" ? "What should happen to calls?" : "Anything we should know? (optional)"}
          errorMessage={issueFor("callInstructions") ?? undefined}
          value={draft.callInstructions}
          onChange={(v) => setDraft((d) => ({ ...d, callInstructions: v }))}
        />
      )}

      {draft.callOption && draft.callOption !== "forward" && (
        <Input
          icon={<PhoneCall aria-hidden />}
          label="Urgent contact number for callers (optional)"
          description="If you'd like the greeting to give callers a number for urgent matters."
          className="max-w-sm"
          inputMode="tel"
          value={draft.emergencyContact}
          onChange={(v) => setDraft((d) => ({ ...d, emergencyContact: v }))}
        />
      )}
    </div>
  );
}

function StepGreeting({ draft, setDraft, ctx, templates, activeTemplateId, renderedTemplate, issueFor }: { draft: Draft; setDraft: SetDraft; ctx: Ctx; templates: Template[]; activeTemplateId: string | null; renderedTemplate: string; vars: unknown; issueFor: (p: string) => string | null }) {
  const words = draft.greetingText.trim().split(/\s+/).filter(Boolean).length;
  const seconds = Math.max(1, Math.round((words / 150) * 60));
  return (
    <div className="flex flex-col gap-section">
      <Question icon={<MessageSquareText aria-hidden />} title="What should callers hear?">
        {(labelledBy) => (
          <ChoiceCardGroup
            aria-labelledby={labelledBy}
            value={draft.greetingMode}
            onChange={(v) => {
              if (v === "template") setDraft((d) => ({ ...d, greetingMode: "template", greetingEdited: false }));
              else if (v === "custom") setDraft((d) => ({ ...d, greetingMode: "custom", greetingEdited: true }));
              else if (v === "previous") setDraft((d) => ({ ...d, greetingMode: "previous", greetingEdited: true, greetingText: ctx.previousGreeting!.greetingText }));
              else if (v === "assist") setDraft((d) => ({ ...d, greetingMode: "assist" }));
              else if (v === "audio") setDraft((d) => ({ ...d, greetingMode: "audio" }));
            }}
          >
            <ChoiceCard icon={<Sparkles aria-hidden />} value="template" title="Use our recommended wording" description="Filled in with your business name and dates." />
            <ChoiceCard icon={<PenLine aria-hidden />} value="custom" title="Write my own" />
            {ctx.previousGreeting && <ChoiceCard icon={<History aria-hidden />} value="previous" title="Reuse my last greeting" description={`From ${ctx.previousGreeting.campaignName}. You can edit it.`} />}
            <ChoiceCard icon={<Mic aria-hidden />} value="audio" title="Record or upload audio" description="Say it in your own voice, or send us a recording." />
            <ChoiceCard icon={<Wand2 aria-hidden />} value="assist" title="Ask TranTech to write it" description="We'll send you the wording with our confirmation." />
          </ChoiceCardGroup>
        )}
      </Question>

      {draft.greetingMode === "template" && templates.length > 1 && (
        <Select icon={<Sparkles aria-hidden />} label="Style" className="max-w-sm" value={activeTemplateId ?? ""} options={templates.map((t) => ({ value: t.id, label: t.name }))} onChange={(v) => setDraft((d) => ({ ...d, templateId: v, greetingEdited: false }))} />
      )}

      {draft.greetingMode === "audio" && (
        <GreetingAudioInput value={draft.greetingAudio} error={issueFor("greetingAudio")} onChange={(a) => setDraft((d) => ({ ...d, greetingAudio: a }))} />
      )}

      {draft.greetingMode !== "assist" && draft.greetingMode !== "audio" && (
        <div className="flex flex-col gap-3">
          <Textarea
            label="Greeting"
            rows={7}
            maxLength={1200}
            description={`About ${seconds} seconds when read aloud. Plain words work best — avoid web addresses.`}
            errorMessage={issueFor("greetingText") ?? undefined}
            value={draft.greetingText}
            onChange={(v) => setDraft((d) => ({ ...d, greetingText: v, greetingEdited: true, greetingMode: d.greetingMode === "template" ? "custom" : d.greetingMode }))}
          />
          {draft.greetingEdited && renderedTemplate && draft.greetingMode !== "previous" && (
            <LinkButton size="sm" className="self-start" onPress={() => setDraft((d) => ({ ...d, greetingMode: "template", greetingEdited: false }))}>
              Reset to recommended wording
            </LinkButton>
          )}
        </div>
      )}

      {draft.greetingMode !== "assist" && draft.greetingMode !== "audio" && draft.greetingText.includes("[") && (
        <Alert tone="warning" title="Some details are still blank (shown in [brackets]). Check your dates on step 1, or edit the greeting." />
      )}
    </div>
  );
}

function StepReview({ draft, setDraft, ctx, onEdit, changing }: { draft: Draft; setDraft: SetDraft; ctx: Ctx; onEdit: (s: Step) => void; changing: boolean }) {
  const reduce = useReducedMotion();
  const [noteOpen, setNoteOpen] = useState(() => draft.notes.trim().length > 0);
  const noteId = useId();
  const ease = [0.32, 0.72, 0, 1] as const;
  const t = { duration: reduce ? 0 : 0.22, ease };
  return (
    <motion.div layout="position" transition={t} className="flex flex-col gap-section">
      {!changing && (
        <Alert tone="info" title={`You're telling us ${ctx.businessName} doesn't need any changes`}>
          Tap “Confirm: no changes needed” to let us know. Your phones stay exactly as they are. If something does need to change, press Back and choose how you&apos;ll be operating.
        </Alert>
      )}
      <Panel>
        <RequestSummary draft={{ ...draft, contactName: "", contactEmail: "", contactPhone: "", notes: "" }} ctx={ctx} onEdit={onEdit} audioSrc={draft.greetingAudio ? portalAudioUrl(draft.greetingAudio.id) : undefined} />
      </Panel>

      <section className="flex flex-col gap-item">
        <div className="flex flex-col items-start gap-related">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={noteOpen}
            aria-controls={noteId}
            leadingIcon={<ChevronDown aria-hidden className={cx("transition-transform duration-200 motion-reduce:transition-none", noteOpen && "rotate-180")} />}
            onPress={() => setNoteOpen((o) => !o)}
          >
            {draft.notes.trim() ? "Note for our team" : "Add a note for our team"}
            <span className="font-normal text-fg-muted">&nbsp;(optional)</span>
          </Button>
          <p className="text-sm text-fg-muted">{ctx.confirmEmail ? `We'll send confirmation to ${ctx.confirmEmail}, the address you verified.` : "We'll confirm with you once it's set up."}</p>
        </div>
        <AnimatePresence initial={false}>
          {noteOpen && (
            <motion.div
              id={noteId}
              key="note"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={t}
              className="-mx-1 overflow-hidden px-1"
            >
              <div className="pb-1 pt-related">
                <Textarea aria-label="Note for our team" autoFocus={!draft.notes} value={draft.notes} onChange={(v) => setDraft((d) => ({ ...d, notes: v }))} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <p className="text-base text-fg-secondary">
        {changing ? "Sending this doesn't change your phones straight away. A TranTech technician will review your request, set it up and let you know once it's done." : "We'll note your answer and leave your phones as they are."}
        {ctx.campaign.responseDeadline && ` Please send it by ${formatShortDate(ctx.campaign.responseDeadline)}.`}
      </p>
    </motion.div>
  );
}
