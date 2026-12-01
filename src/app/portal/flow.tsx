"use client";

import { ArrowLeft, ArrowRight, Check, CircleAlert, CloudOff, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { RequestSummary } from "@/components/portal/summary";
import { buttonClass, cx, Field, Notice } from "@/components/ui";
import { greetingVarsFromDraft, renderTemplate } from "@/lib/greeting";
import { IMPLEMENTATION_STATUS } from "@/lib/labels";
import { checkForwardingNumber } from "@/lib/phone";
import { describePeriod, holidayPeriod, shutdownPeriod, type HolidayOption, type TradingDay } from "@/lib/portal/presets";
import { CALL_OPTION_LABELS, needsGreeting, validateForSubmit, type CallOption, type Draft, type Period, type ValidationIssue } from "@/lib/portal/schema";
import { formatDate, formatInstant, formatShortDate, timezoneAbbreviation, timezoneLabel } from "@/lib/time";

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

export function PortalFlow({ initial, ctx }: { initial: Initial; ctx: Ctx }) {
  const router = useRouter();
  const hasSubmitted = Boolean(initial.submitted);
  const [mode, setMode] = useState<"edit" | "status" | "done">(hasSubmitted ? "status" : "edit");
  const [draft, setDraftState] = useState<Draft>(() => ({ ...initial.draft, step: hasSubmitted ? 1 : initial.draft.step }));
  const [submitted, setSubmitted] = useState(initial.submitted);
  const [reference] = useState(initial.reference);
  const [statusKey, setStatusKey] = useState(initial.implementationStatus);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [conflict, setConflict] = useState<{ version: number; draft: Draft } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [doneInfo, setDoneInfo] = useState<{ submittedAt: string; revisionNumber: number } | null>(null);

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
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid='true'], [data-issue]")?.focus());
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

  const issueFor = (path: string) => issues.find((i) => i.path === path)?.message ?? null;
  const issueStartsWith = (prefix: string) => issues.filter((i) => i.path.startsWith(prefix));

  // ── status & confirmation screens ─────────────────────────────────────────
  if (mode === "done" || mode === "status") {
    const status = IMPLEMENTATION_STATUS[statusKey] ?? IMPLEMENTATION_STATUS.awaiting_review;
    const shown = submitted?.draft ?? draft;
    return (
      <div className="animate-rise">
        {mode === "done" ? (
          <>
            <div className="mb-4 flex size-10 items-center justify-center rounded-full bg-success-soft text-success">
              <Check size={20} strokeWidth={2} aria-hidden />
            </div>
            <h1 ref={headingRef} tabIndex={-1} className="text-[28px] leading-tight text-ink outline-none">
              {doneInfo && doneInfo.revisionNumber > 1 ? "Your changes have been sent" : "Thanks — we've got it"}
            </h1>
            <p className="mt-3 max-w-[54ch] text-[16px] leading-relaxed text-ink-2">
              We haven&apos;t changed your phone system yet. A TranTech technician will review your request, set it up and let you know once it&apos;s been checked.
            </p>
          </>
        ) : (
          <>
            <p className="text-[14px] font-medium text-muted">{ctx.campaign.name}</p>
            <h1 ref={headingRef} tabIndex={-1} className="mt-1 text-[28px] leading-tight text-ink outline-none">
              Your request
            </h1>
          </>
        )}

        {initial.responseStatus === "amendment_requested" && initial.clarification && mode === "status" && (
          <Notice tone="warning" title="TranTech needs a little more detail" className="mt-6">
            <p className="whitespace-pre-line">{initial.clarification}</p>
            <p className="mt-2">Select “Make a change” below to update your request.</p>
          </Notice>
        )}

        <dl className="mt-8 grid grid-cols-2 gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-5 sm:grid-cols-3">
          <div>
            <dt className="text-[13px] text-muted">Reference</dt>
            <dd className="tabular mt-0.5 font-mono text-[15px] font-medium text-ink">{reference}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Sent</dt>
            <dd className="mt-0.5 text-[15px] text-ink">{submitted ? formatInstant(submitted.submittedAt, ctx.timezone) : "—"}</dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-[13px] text-muted">Status</dt>
            <dd className="mt-0.5 text-[15px] text-ink">{status.clientLabel}</dd>
          </div>
        </dl>

        <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <RequestSummary draft={shown} ctx={ctx} />
        </div>

        {mode === "done" && (
          <ol className="mt-8 space-y-3 text-[15px] text-ink-2">
            {[
              ctx.emailEnabled ? `We're sending a copy to ${shown.contactEmail || "you"}.` : `Keep your reference. We'll confirm with you at ${shown.contactEmail || "your contact details"}.`,
              "A technician reviews it and sets it up in your phone system.",
              "We let you know when it's been set up and checked.",
            ].map((t, i) => (
              <li key={i} className="flex gap-3">
                <span className="tabular flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-[12px] font-medium text-muted">{i + 1}</span>
                <span className="pt-0.5">{t}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            className={buttonClass("secondary", "lg", "w-full sm:w-auto")}
            onClick={() => {
              setDraftState({ ...(submitted?.draft ?? draft), step: 1 });
              draftRef.current = { ...(submitted?.draft ?? draft), step: 1 };
              setMode("edit");
            }}
          >
            Make a change
          </button>
        </div>
        <p className="mt-3 text-[13px] text-muted">Changes go back to our team for review before anything is updated.</p>
      </div>
    );
  }

  // ── editing screens ────────────────────────────────────────────────────────
  return (
    <div>
      <div className="mb-8">
        <div className="flex items-start justify-between gap-4">
          <p className="text-[14px] font-medium text-muted">{ctx.campaign.name}</p>
          <SaveIndicator state={saveState} />
        </div>
        <h1 ref={headingRef} tabIndex={-1} className="mt-1 text-[26px] leading-tight text-ink outline-none sm:text-[28px]">
          {STEP_TITLES[step]}
        </h1>
        <div className="mt-4 flex items-center gap-3">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={stepIndex + 1} aria-label="Progress">
            <div className="h-full rounded-full bg-accent transition-[width] duration-300 ease-[var(--ease-out)]" style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} />
          </div>
          <span className="tabular shrink-0 text-[13px] text-muted">
            Step {stepIndex + 1} of {steps.length}
          </span>
        </div>
        {hasSubmitted && (
          <p className="mt-3 text-[13px] text-muted">
            You&apos;re changing request {reference}. Nothing changes until you send it again.{" "}
            <button type="button" className="link" onClick={() => setMode("status")}>
              Cancel
            </button>
          </p>
        )}
      </div>

      {conflict && (
        <Notice tone="warning" title="This request was changed in another window" className="mb-6">
          <p>To avoid overwriting newer answers, load the latest version before continuing.</p>
          <button
            type="button"
            className={buttonClass("secondary", "sm", "mt-3")}
            onClick={() => {
              versionRef.current = conflict.version;
              draftRef.current = conflict.draft;
              setDraftState(conflict.draft);
              setConflict(null);
              setSaveState("saved");
            }}
          >
            Load latest version
          </button>
        </Notice>
      )}

      <div key={step} className="animate-rise">
        {step === 1 && <StepHours draft={draft} setDraft={setDraft} ctx={ctx} issueFor={issueFor} issueStartsWith={issueStartsWith} />}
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
          <StepReview draft={draft} setDraft={setDraft} ctx={ctx} issueFor={issueFor} onEdit={goTo} changing={changing} />
        )}
      </div>

      {issues.length > 0 && step !== 4 && (
        <p role="alert" data-issue tabIndex={-1} className="mt-6 flex items-center gap-2 text-[14px] font-medium text-danger outline-none">
          <CircleAlert size={16} strokeWidth={1.75} aria-hidden /> {issues.length === 1 ? issues[0].message : `Check the ${issues.length} highlighted answers.`}
        </p>
      )}
      {submitError && (
        <Notice tone="danger" className="mt-6">
          {submitError}
        </Notice>
      )}

      <div className="mt-8 flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        {stepIndex > 0 ? (
          <button type="button" className={buttonClass("ghost", "lg", "w-full sm:w-auto")} onClick={() => goTo(steps[stepIndex - 1])}>
            <ArrowLeft size={18} strokeWidth={1.75} aria-hidden /> Back
          </button>
        ) : (
          <span />
        )}
        {step === 4 ? (
          <button type="button" className={buttonClass("primary", "lg", "w-full sm:w-auto")} disabled={submitting || Boolean(conflict)} onClick={submit}>
            {submitting ? (
              <>
                <LoaderCircle size={18} className="animate-spin" aria-hidden /> Sending…
              </>
            ) : hasSubmitted ? (
              "Send changes to TranTech"
            ) : (
              "Send to TranTech"
            )}
          </button>
        ) : (
          <button type="button" className={buttonClass("primary", "lg", "w-full sm:w-auto")} onClick={next} disabled={Boolean(conflict)}>
            Continue <ArrowRight size={18} strokeWidth={1.75} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  const map: Record<SaveState, { text: string; icon: ReactNode; cls: string } | null> = {
    idle: null,
    saving: { text: "Saving…", icon: <LoaderCircle size={14} className="animate-spin" aria-hidden />, cls: "text-muted" },
    saved: { text: "Saved", icon: <Check size={14} strokeWidth={2} aria-hidden />, cls: "text-muted" },
    error: { text: "Not saved — retrying", icon: <CircleAlert size={14} strokeWidth={1.75} aria-hidden />, cls: "text-danger" },
    offline: { text: "Offline — will save when you reconnect", icon: <CloudOff size={14} strokeWidth={1.75} aria-hidden />, cls: "text-warning" },
    conflict: { text: "Changed elsewhere", icon: <CircleAlert size={14} strokeWidth={1.75} aria-hidden />, cls: "text-warning" },
  };
  const m = map[state];
  return (
    <p aria-live="polite" className={cx("flex min-h-5 items-center gap-1.5 text-[13px]", m?.cls)}>
      {m?.icon}
      {m?.text}
    </p>
  );
}

type SetDraft = (u: (d: Draft) => Draft) => void;

function Choice({ name, checked, onChange, title, description, invalid }: { name: string; checked: boolean; onChange: () => void; title: string; description?: string; invalid?: boolean }) {
  return (
    <label className="choice">
      <input type="radio" name={name} checked={checked} onChange={onChange} data-invalid={invalid || undefined} />
      <span>
        <span className="block text-[15px] font-medium text-ink">{title}</span>
        {description && <span className="mt-0.5 block text-[14px] text-muted">{description}</span>}
      </span>
    </label>
  );
}

function StepHours({ draft, setDraft, ctx, issueFor, issueStartsWith }: { draft: Draft; setDraft: SetDraft; ctx: Ctx; issueFor: (p: string) => string | null; issueStartsWith: (p: string) => ValidationIssue[] }) {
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
  const addPeriod = (p: Period) => setDraft((d) => ({ ...d, periods: [...d.periods, p] }));
  const addedHolidayIds = new Set(draft.periods.map((p) => p.holidayId).filter(Boolean));
  const upcoming = ctx.holidays.filter((h) => h.holidayDate >= ctx.today);
  const multiSite = ctx.locations.length + ctx.phoneSystems.length > 1;

  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="mb-3 text-[16px] font-medium text-ink">How will {ctx.businessName} be operating?</legend>
        <div className="grid gap-2">
          <Choice name="operation" checked={draft.operation === "normal"} onChange={() => setOperation("normal")} title="Open as normal" description="No changes to your phones." invalid={Boolean(issueFor("operation"))} />
          <Choice name="operation" checked={draft.operation === "closed"} onChange={() => setOperation("closed")} title="Closed" description="For one or more days, such as a Christmas shutdown." invalid={Boolean(issueFor("operation"))} />
          <Choice name="operation" checked={draft.operation === "reduced"} onChange={() => setOperation("reduced")} title="Open with reduced hours" description="Shorter hours on some days." invalid={Boolean(issueFor("operation"))} />
          <Choice name="operation" checked={draft.operation === "custom"} onChange={() => setOperation("custom")} title="A mix of both" description="Closed some days, shorter hours on others." invalid={Boolean(issueFor("operation"))} />
        </div>
        {issueFor("operation") && <p className="mt-2 text-[13px] font-medium text-danger">{issueFor("operation")}</p>}
      </fieldset>

      {draft.operation && draft.operation !== "normal" && (
        <>
          <section>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[16px] font-medium text-ink">Your dates</h2>
              <p className="text-[13px] text-muted">Times are {tz}</p>
            </div>
            <div className="space-y-3">
              {draft.periods.map((p, i) => (
                <PeriodEditor key={p.id} period={p} index={i} timezone={ctx.timezone} today={ctx.today} onChange={(patch) => updatePeriod(p.id, patch)} onRemove={() => removePeriod(p.id)} issues={issueStartsWith(`periods.${i}`)} />
              ))}
              {draft.periods.length === 0 && <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong px-4 py-6 text-center text-[14px] text-muted">No dates added yet.</p>}
            </div>
            {issueFor("periods") && <p className="mt-2 text-[13px] font-medium text-danger">{issueFor("periods")}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={buttonClass("secondary", "sm")} onClick={() => addPeriod(closedPeriod(ctx.campaign.periodStart))}>
                <Plus size={14} aria-hidden /> Add closed dates
              </button>
              <button type="button" className={buttonClass("secondary", "sm")} onClick={() => addPeriod(reducedPeriod(ctx.campaign.periodStart, ctx.campaign.periodStart))}>
                <Plus size={14} aria-hidden /> Add reduced hours
              </button>
            </div>
          </section>

          {upcoming.length > 0 && (
            <section>
              <h2 className="text-[16px] font-medium text-ink">Public holidays near these dates</h2>
              <p className="mt-1 text-[14px] text-muted">Add any you&apos;re closed for. We&apos;ve matched these to {ctx.businessName}&apos;s location.</p>
              <ul className="mt-3 divide-y divide-line rounded-[var(--radius-card)] border border-line bg-surface">
                {upcoming.slice(0, 10).map((h) => {
                  const added = addedHolidayIds.has(h.id);
                  return (
                    <li key={h.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-ink">{h.name}</p>
                        <p className="text-[13px] text-muted">
                          {formatDate(h.holidayDate, { year: false })}
                          {h.partDayStart ? ` · from ${h.partDayStart.slice(0, 5) === "18:00" ? "6 pm" : h.partDayStart.slice(0, 5) === "19:00" ? "7 pm" : h.partDayStart.slice(0, 5)}` : ""}
                          {h.regionalNote ? ` · ${h.regionalNote}` : ""}
                        </p>
                      </div>
                      <button type="button" disabled={added} className={buttonClass(added ? "ghost" : "secondary", "sm")} onClick={() => addPeriod(holidayPeriod(h, newId))}>
                        {added ? (
                          <>
                            <Check size={14} aria-hidden /> Added
                          </>
                        ) : (
                          "Add"
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {draft.operation === "custom" && (
            <Field label="Anything else about your hours?" htmlFor="customHours" optional error={issueFor("customHours")} hint="For example: “Open 9–12 on weekdays between Christmas and New Year, closed on public holidays.”">
              <textarea id="customHours" className="control" value={draft.customHours} onChange={(e) => setDraft((d) => ({ ...d, customHours: e.target.value }))} aria-invalid={Boolean(issueFor("customHours")) || undefined} />
            </Field>
          )}

          {multiSite && (
            <fieldset>
              <legend className="mb-3 text-[16px] font-medium text-ink">Which phones does this apply to?</legend>
              <div className="grid gap-2">
                <Choice name="scope" checked={draft.scope.mode === "all"} onChange={() => setDraft((d) => ({ ...d, scope: { ...d.scope, mode: "all" } }))} title="All of them" />
                <Choice name="scope" checked={draft.scope.mode === "selected"} onChange={() => setDraft((d) => ({ ...d, scope: { ...d.scope, mode: "selected" } }))} title="Only some" />
              </div>
              {draft.scope.mode === "selected" && (
                <div className="mt-3 grid gap-2 pl-1">
                  {ctx.locations.map((l) => (
                    <ScopeCheck key={l.id} label={l.name} hint="Location" checked={draft.scope.locationIds.includes(l.id)} onChange={(on) => setDraft((d) => ({ ...d, scope: { ...d.scope, locationIds: on ? [...d.scope.locationIds, l.id] : d.scope.locationIds.filter((x) => x !== l.id) } }))} />
                  ))}
                  {ctx.phoneSystems.map((p) => (
                    <ScopeCheck key={p.id} label={p.name} hint={p.phoneNumbers.join(", ") || "Phone system"} checked={draft.scope.phoneSystemIds.includes(p.id)} onChange={(on) => setDraft((d) => ({ ...d, scope: { ...d.scope, phoneSystemIds: on ? [...d.scope.phoneSystemIds, p.id] : d.scope.phoneSystemIds.filter((x) => x !== p.id) } }))} />
                  ))}
                </div>
              )}
              {issueFor("scope") && <p className="mt-2 text-[13px] font-medium text-danger">{issueFor("scope")}</p>}
            </fieldset>
          )}
        </>
      )}

      {draft.operation === "normal" && (
        <Notice tone="info">
          Great — we&apos;ll note that {ctx.businessName} is open as normal and leave your phones as they are. Continue to confirm your details.
        </Notice>
      )}
    </div>
  );
}

function closedPeriod(start: string): Period {
  return { id: newId(), kind: "closed", label: "", holidayId: null, startDate: start, startTime: "17:00", endDate: start, endTime: "08:30", dailyOpen: "", dailyClose: "" };
}
function reducedPeriod(start: string, end: string): Period {
  return { id: newId(), kind: "reduced_hours", label: "", holidayId: null, startDate: start, startTime: "", endDate: end, endTime: "", dailyOpen: "09:00", dailyClose: "13:00" };
}

function ScopeCheck({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="choice py-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-[14px] font-medium text-ink">{label}</span>
        <span className="block text-[13px] text-muted">{hint}</span>
      </span>
    </label>
  );
}

function PeriodEditor({ period: p, index, timezone, today, onChange, onRemove, issues }: { period: Period; index: number; timezone: string; today: string; onChange: (patch: Partial<Period>) => void; onRemove: () => void; issues: ValidationIssue[] }) {
  const err = (field: string) => issues.find((i) => i.path === `periods.${index}.${field}`)?.message ?? null;
  const idp = `p${index}`;
  return (
    <div className={cx("rounded-[var(--radius-card)] border bg-surface p-4", issues.length ? "border-[rgb(179_38_58/0.45)]" : "border-line")}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="inline-flex rounded-[var(--radius-control)] bg-sunken p-0.5" role="group" aria-label="Type of change">
          {(["closed", "reduced_hours"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={p.kind === k} onClick={() => onChange(k === "closed" ? { kind: k, startTime: p.startTime || "17:00", endTime: p.endTime || "08:30" } : { kind: k, dailyOpen: p.dailyOpen || "09:00", dailyClose: p.dailyClose || "13:00" })} className={cx("rounded-[6px] px-3 py-1 text-[13px] font-medium transition-colors", p.kind === k ? "bg-surface text-ink shadow-[var(--shadow-hairline)]" : "text-muted hover:text-ink")}>
              {k === "closed" ? "Closed" : "Reduced hours"}
            </button>
          ))}
        </div>
        <button type="button" onClick={onRemove} className={buttonClass("ghost", "sm")} aria-label={`Remove ${p.label || "these dates"}`}>
          <Trash2 size={14} strokeWidth={1.75} aria-hidden />
        </button>
      </div>

      <Field label="Name" htmlFor={`${idp}-label`} optional>
        <input id={`${idp}-label`} className="control" value={p.label} maxLength={80} placeholder={p.kind === "closed" ? "Christmas break" : "Holiday hours"} onChange={(e) => onChange({ label: e.target.value })} />
      </Field>

      {p.kind === "closed" ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <fieldset className="grid grid-cols-[1fr_auto] gap-2">
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Closes</legend>
            <input aria-label="Closing date" type="date" className="control" min={today} value={p.startDate} onChange={(e) => onChange({ startDate: e.target.value, endDate: p.endDate && p.endDate >= e.target.value ? p.endDate : e.target.value })} aria-invalid={Boolean(err("startDate")) || undefined} />
            <input aria-label="Closing time" type="time" step={900} className="control w-[120px]" value={p.startTime} onChange={(e) => onChange({ startTime: e.target.value })} aria-invalid={Boolean(err("startTime")) || undefined} />
          </fieldset>
          <fieldset className="grid grid-cols-[1fr_auto] gap-2">
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Reopens</legend>
            <input aria-label="Reopening date" type="date" className="control" min={p.startDate || today} value={p.endDate} onChange={(e) => onChange({ endDate: e.target.value })} aria-invalid={Boolean(err("endDate")) || undefined} />
            <input aria-label="Reopening time" type="time" step={900} className="control w-[120px]" value={p.endTime} onChange={(e) => onChange({ endTime: e.target.value })} aria-invalid={Boolean(err("endTime")) || undefined} />
          </fieldset>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">From and to (inclusive)</legend>
            <input aria-label="First day" type="date" className="control" min={today} value={p.startDate} onChange={(e) => onChange({ startDate: e.target.value, endDate: p.endDate && p.endDate >= e.target.value ? p.endDate : e.target.value })} aria-invalid={Boolean(err("startDate")) || undefined} />
            <input aria-label="Last day" type="date" className="control" min={p.startDate || today} value={p.endDate} onChange={(e) => onChange({ endDate: e.target.value })} aria-invalid={Boolean(err("endDate")) || undefined} />
          </fieldset>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Open each day</legend>
            <input aria-label="Opening time" type="time" step={900} className="control" value={p.dailyOpen} onChange={(e) => onChange({ dailyOpen: e.target.value })} aria-invalid={Boolean(err("dailyOpen")) || undefined} />
            <input aria-label="Closing time" type="time" step={900} className="control" value={p.dailyClose} onChange={(e) => onChange({ dailyClose: e.target.value })} aria-invalid={Boolean(err("dailyClose")) || undefined} />
          </fieldset>
        </div>
      )}

      {issues.length > 0 ? (
        <p className="mt-3 text-[13px] font-medium text-danger">{issues[0].message}</p>
      ) : (
        <p className="mt-3 text-[13px] text-muted">{describePeriod(p, timezone)}</p>
      )}
    </div>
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

function StepCalls({ draft, setDraft, issueFor }: { draft: Draft; setDraft: SetDraft; issueFor: (p: string) => string | null }) {
  const forward = draft.forwardNumber.trim() ? checkForwardingNumber(draft.forwardNumber) : null;
  const options: CallOption[] = ["greeting_voicemail", "greeting_only", "forward", "message_disconnect", "existing", "recommend", "custom"];
  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="mb-3 text-[16px] font-medium text-ink">When someone calls while you&apos;re closed…</legend>
        <div className="grid gap-2">
          {options.map((o) => (
            <Choice key={o} name="callOption" checked={draft.callOption === o} onChange={() => setDraft((d) => ({ ...d, callOption: o, greetingEdited: d.callOption === o ? d.greetingEdited : false, greetingMode: d.greetingMode === "custom" && d.callOption !== o ? "template" : d.greetingMode }))} title={CALL_OPTION_LABELS[o]} description={CALL_DESCRIPTIONS[o]} invalid={Boolean(issueFor("callOption"))} />
          ))}
        </div>
        {issueFor("callOption") && <p className="mt-2 text-[13px] font-medium text-danger">{issueFor("callOption")}</p>}
      </fieldset>

      {draft.callOption === "forward" && (
        <Field label="Forward calls to" htmlFor="forwardNumber" error={issueFor("forwardNumber")} hint={forward?.ok ? `${forward.kind}: ${forward.display}` : "An Australian mobile or landline, e.g. 0412 345 678"}>
          <input id="forwardNumber" className="control max-w-xs" inputMode="tel" autoComplete="tel" value={draft.forwardNumber} onChange={(e) => setDraft((d) => ({ ...d, forwardNumber: e.target.value }))} aria-invalid={Boolean(issueFor("forwardNumber")) || (forward !== null && !forward.ok) || undefined} />
          {forward && !forward.ok && !issueFor("forwardNumber") && <p className="text-[12px] text-danger">{forward.error}</p>}
          {forward?.ok && forward.risk === "review" && <p className="text-[12px] font-medium text-warning">{forward.reason}. We&apos;ll check this with you before switching it on.</p>}
          <p className="mt-1 text-[13px] text-muted">For your security, we&apos;ll confirm this number with you on a contact number we already hold before turning forwarding on.</p>
        </Field>
      )}

      {(draft.callOption === "custom" || draft.callOption === "existing" || draft.callOption === "recommend") && (
        <Field label={draft.callOption === "custom" ? "What should happen to calls?" : "Anything we should know?"} htmlFor="callInstructions" optional={draft.callOption !== "custom"} error={issueFor("callInstructions")}>
          <textarea id="callInstructions" className="control" value={draft.callInstructions} onChange={(e) => setDraft((d) => ({ ...d, callInstructions: e.target.value }))} aria-invalid={Boolean(issueFor("callInstructions")) || undefined} />
        </Field>
      )}

      {draft.callOption && draft.callOption !== "forward" && (
        <Field label="Urgent contact number for callers" htmlFor="emergency" optional hint="If you'd like the greeting to give callers a number for urgent matters.">
          <input id="emergency" className="control max-w-xs" inputMode="tel" value={draft.emergencyContact} onChange={(e) => setDraft((d) => ({ ...d, emergencyContact: e.target.value }))} />
        </Field>
      )}
    </div>
  );
}

function StepGreeting({ draft, setDraft, ctx, templates, activeTemplateId, renderedTemplate, issueFor }: { draft: Draft; setDraft: SetDraft; ctx: Ctx; templates: Template[]; activeTemplateId: string | null; renderedTemplate: string; vars: unknown; issueFor: (p: string) => string | null }) {
  const words = draft.greetingText.trim().split(/\s+/).filter(Boolean).length;
  const seconds = Math.max(1, Math.round((words / 150) * 60));
  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="mb-3 text-[16px] font-medium text-ink">What should callers hear?</legend>
        <div className="grid gap-2">
          <Choice name="greetingMode" checked={draft.greetingMode === "template"} onChange={() => setDraft((d) => ({ ...d, greetingMode: "template", greetingEdited: false }))} title="Use our recommended wording" description="Filled in with your business name and dates." />
          <Choice name="greetingMode" checked={draft.greetingMode === "custom"} onChange={() => setDraft((d) => ({ ...d, greetingMode: "custom", greetingEdited: true }))} title="Write my own" />
          {ctx.previousGreeting && (
            <Choice name="greetingMode" checked={draft.greetingMode === "previous"} onChange={() => setDraft((d) => ({ ...d, greetingMode: "previous", greetingEdited: true, greetingText: ctx.previousGreeting!.greetingText }))} title="Reuse my last greeting" description={`From ${ctx.previousGreeting.campaignName}. You can edit it.`} />
          )}
          <Choice name="greetingMode" checked={draft.greetingMode === "assist"} onChange={() => setDraft((d) => ({ ...d, greetingMode: "assist" }))} title="Ask TranTech to write it" description="We'll send you the wording with our confirmation." />
        </div>
      </fieldset>

      {draft.greetingMode === "template" && templates.length > 1 && (
        <Field label="Style" htmlFor="template">
          <select id="template" className="control max-w-sm" value={activeTemplateId ?? ""} onChange={(e) => setDraft((d) => ({ ...d, templateId: e.target.value, greetingEdited: false }))}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      {draft.greetingMode !== "assist" && (
        <Field label="Greeting" htmlFor="greetingText" error={issueFor("greetingText")} hint={`About ${seconds} seconds when read aloud. Plain words work best — avoid web addresses.`}>
          <textarea
            id="greetingText"
            className="control min-h-[160px] text-[15px]"
            value={draft.greetingText}
            maxLength={1200}
            onChange={(e) => setDraft((d) => ({ ...d, greetingText: e.target.value, greetingEdited: true, greetingMode: d.greetingMode === "template" ? "custom" : d.greetingMode }))}
            aria-invalid={Boolean(issueFor("greetingText")) || undefined}
          />
          {draft.greetingEdited && renderedTemplate && draft.greetingMode !== "previous" && (
            <button type="button" className="link mt-1 self-start text-[13px]" onClick={() => setDraft((d) => ({ ...d, greetingMode: "template", greetingEdited: false }))}>
              Reset to recommended wording
            </button>
          )}
        </Field>
      )}

      {draft.greetingMode !== "assist" && draft.greetingText.includes("[") && (
        <Notice tone="warning">Some details are still blank (shown in [brackets]). Check your dates on step 1, or edit the greeting.</Notice>
      )}
    </div>
  );
}

function StepReview({ draft, setDraft, ctx, issueFor, onEdit, changing }: { draft: Draft; setDraft: SetDraft; ctx: Ctx; issueFor: (p: string) => string | null; onEdit: (s: Step) => void; changing: boolean }) {
  return (
    <div className="space-y-8">
      <div className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <RequestSummary draft={{ ...draft, contactName: "", contactEmail: "", contactPhone: "", notes: "" }} ctx={ctx} onEdit={onEdit} />
      </div>

      <section className="space-y-4">
        <h2 className="text-[16px] font-medium text-ink">Your details</h2>
        <p className="-mt-2 text-[14px] text-muted">So we can confirm with you once it&apos;s set up.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name" htmlFor="contactName" error={issueFor("contactName")}>
            <input id="contactName" className="control" autoComplete="name" value={draft.contactName} onChange={(e) => setDraft((d) => ({ ...d, contactName: e.target.value }))} aria-invalid={Boolean(issueFor("contactName")) || undefined} />
          </Field>
          <Field label="Phone" htmlFor="contactPhone" optional>
            <input id="contactPhone" className="control" autoComplete="tel" inputMode="tel" value={draft.contactPhone} onChange={(e) => setDraft((d) => ({ ...d, contactPhone: e.target.value }))} />
          </Field>
          <Field label="Email for confirmation" htmlFor="contactEmail" error={issueFor("contactEmail")} className="sm:col-span-2">
            <input id="contactEmail" type="email" className="control" autoComplete="email" value={draft.contactEmail} onChange={(e) => setDraft((d) => ({ ...d, contactEmail: e.target.value }))} aria-invalid={Boolean(issueFor("contactEmail")) || undefined} />
          </Field>
          <Field label="Anything else for our team?" htmlFor="notes" optional className="sm:col-span-2">
            <textarea id="notes" className="control" value={draft.notes} onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} />
          </Field>
        </div>
      </section>

      <p className="text-[14px] text-ink-2">
        {changing ? "Sending this doesn't change your phones straight away. " : ""}A TranTech technician will review your request{changing ? ", set it up" : ""} and let you know once it&apos;s done.
        {ctx.campaign.responseDeadline && ` Please send it by ${formatShortDate(ctx.campaign.responseDeadline)}.`}
      </p>
    </div>
  );
}
