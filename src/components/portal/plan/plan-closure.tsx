"use client";

import { ArrowLeft, ArrowRight, CalendarDays, Check, MessageSquareText, PhoneForwarded, Voicemail, Wand2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useGreetingTemplateSync, type GreetingCtx } from "@/components/shared/arrangement-editors/greeting-editor";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { Input } from "@/components/ui/input";
import { RangePicker } from "@/components/ui/range-picker";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { duration, easeOut, reveal, spring, stepTransition, stepVariants } from "@/lib/motion";
import { arrangementTitle, describeArrangement, timeOptions, timeLabel } from "@/lib/portal/arrangements";
import type { HolidayOption } from "@/lib/portal/presets";
import { validateForSubmit, type CallOption, type Draft } from "@/lib/portal/schema";
import { formatDate } from "@/lib/time";
import { CALL_CHOICES, callChoiceOf, closedSentence, daysOf, daysProblem, forwardNumberOf, holidaysWithin, withCalls, withClosure, wantsGreeting, type ClosureDays } from "./plan-logic";

export type PlanCtx = {
  businessName: string;
  timezone: string;
  today: string;
  campaign: { periodStart: string; periodEnd: string; responseDeadline: string | null };
  holidays: HolidayOption[];
  locationIds: string[];
  phoneSystemIds: string[];
};

/** Where the journey keeps its draft. Real: the customer's autosaved draft. Demo: a throwaway copy the tour can't leak out of. */
export type PlanStore = {
  draft: Draft;
  setDraft: (update: (d: Draft) => Draft) => void;
  /** Derived text (the suggested greeting): applied without triggering a save. */
  setDraftSilent: (update: (d: Draft) => Draft) => void;
  /** Stops pending autosaves and returns exactly what will be sent. */
  beginSubmit: () => Draft;
  finishSubmit: (draftVersion?: number) => void;
};

export type SubmitInfo = { revisionNumber: number; submittedAt: string; draft: Draft; responseStatus: string; implementationStatus: string };

export type Step = 1 | 2 | 3;
const TITLES: Record<Step, string> = { 1: "When are you closed?", 2: "What happens to your calls?", 3: "Confirm your arrangements" };
const CALL_ICON: Record<string, ReactNode> = { greeting_voicemail: <Voicemail aria-hidden />, greeting_only: <MessageSquareText aria-hidden />, forward: <PhoneForwarded aria-hidden />, recommend: <Wand2 aria-hidden /> };

function days0(draft: Draft, ctx: PlanCtx) {
  return daysOf(draft, ctx.campaign, ctx.today);
}

const newId = () => crypto.randomUUID();
const newKey = () => crypto.randomUUID();

/**
 * The one way to arrange a closure: dates, then what callers experience, then a check before sending.
 * Everything entry points share. Progress lives on the draft, so moving between steps (or leaving
 * and coming back) loses nothing. Sending is explicit and safe to repeat.
 */
export function PlanClosure({
  ctx,
  gctx,
  store,
  reference,
  demo = false,
  forcedStep,
  hasSubmitted,
  onSubmitted,
  onClose,
  onStep,
}: {
  ctx: PlanCtx;
  gctx: GreetingCtx;
  store: PlanStore;
  reference: string;
  /** A demonstration for the guided tour: nothing is saved or sent. */
  demo?: boolean;
  forcedStep?: Step;
  hasSubmitted: boolean;
  onSubmitted: (info: SubmitInfo) => void;
  onClose: () => void;
  /** Which step is showing, so contextual hints can match it. */
  onStep?: (step: Step) => void;
}) {
  const { draft, setDraft, setDraftSilent } = store;
  const [stepState, setStepState] = useState<Step>(1);
  const step = forcedStep ?? stepState;
  const [dir, setDir] = useState(1);
  const [days, setDays] = useState<ClosureDays | null>(() => daysOf(draft, ctx.campaign, ctx.today));
  const [attempted, setAttempted] = useState<Step | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ reference: string } | null>(null);
  const submittingRef = useRef(false);
  const keyRef = useRef(newKey());
  const heading = useRef<HTMLHeadingElement>(null);
  const focusPending = useRef(false);
  const [showTimes, setShowTimes] = useState(() => Boolean(days0(draft, ctx)?.closeAt || days0(draft, ctx)?.reopenAt));

  useGreetingTemplateSync(draft, setDraftSilent, gctx);
  useEffect(() => onStep?.(step), [step, onStep]);

  const validation = useMemo(
    () => validateForSubmit(draft, { timezone: ctx.timezone, campaignStart: ctx.campaign.periodStart, campaignEnd: ctx.campaign.periodEnd, today: ctx.today, allowedLocationIds: ctx.locationIds, allowedPhoneSystemIds: ctx.phoneSystemIds }),
    [draft, ctx],
  );
  const problem = daysProblem(days, draft, ctx);
  const callIssues = validation.issues.filter((i) => i.step === 2 || i.step === 3);

  function go(to: Step) {
    setDir(to > step ? 1 : -1);
    focusPending.current = !demo;
    setAttempted(null);
    setStepState(to);
  }

  function continueFromDates() {
    if (problem || !days) {
      setAttempted(1);
      return;
    }
    setDraft((d) => {
      let next = withClosure(d, days, newId);
      if (!next.callOption || !next.periods.find((p) => p.kind === "closed")?.calls) next = withCalls(next, callChoiceOf(next), forwardNumberOf(next));
      return next;
    });
    go(2);
  }

  function continueFromCalls() {
    if (callIssues.length) {
      setAttempted(2);
      return;
    }
    go(3);
  }

  async function send() {
    if (demo || submittingRef.current) return;
    if (validation.issues.length) {
      // Say what's wrong where it can be fixed, instead of leaving Send dead.
      const early = validation.issues.some((i) => i.step === 1);
      go(early ? 1 : 2);
      setAttempted(early ? 1 : 2);
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const sending = store.beginSubmit();
    try {
      const res = await fetch("/api/portal/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ draft: sending, idempotencyKey: keyRef.current }) });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) {
        store.finishSubmit(typeof body.draftVersion === "number" ? body.draftVersion : undefined);
        keyRef.current = newKey();
        setSent({ reference: body.reference ?? reference });
        onSubmitted({ revisionNumber: body.revisionNumber, submittedAt: body.submittedAt, draft: sending, responseStatus: body.responseStatus, implementationStatus: body.implementationStatus });
        return;
      }
      if (res.status === 422) setSubmitError("Something still needs your attention. Go back, check your answers and try again. Nothing was lost.");
      else if (body.reason === "unchanged") setSubmitError("Nothing has changed since your last request, so there's nothing new to send.");
      else if (res.status === 401) setSubmitError("Your session has ended. Open the link from your email again. Your answers are saved.");
      else setSubmitError("We couldn't send your request. Nothing was lost. Check your connection and try again.");
    } catch {
      setSubmitError("We couldn't reach TranTech. Nothing was lost. Check your connection and try again.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (sent) return <Sent reference={sent.reference} onDone={onClose} />;

  const closeLabel = step === 1 ? "Save and close" : "Back";
  const primaryLabel = step < 3 ? "Continue" : submitting ? "Sending…" : "Send to TranTech";
  const primaryDisabled = demo && step !== 3 ? true : step === 3 && demo;
  const pressPrimary = () => (step === 1 ? continueFromDates() : step === 2 ? continueFromCalls() : void send());

  return (
    <section aria-labelledby="plan-title" className="mx-auto w-full max-w-3xl">
      <Progress step={step} />
      <div className="mt-6 overflow-hidden rounded-xl border border-line bg-surface shadow-card">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div key={step} custom={dir} variants={stepVariants} initial="enter" animate="center" exit="exit" transition={stepTransition} className="p-5 sm:p-8" onAnimationComplete={() => {
              // Focus the new step's heading once it has actually mounted, so keyboard and screen-reader users land in the right place.
              if (focusPending.current) {
                focusPending.current = false;
                heading.current?.focus();
              }
            }}>
            <h2 id="plan-title" ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-fg outline-none sm:text-3xl">
              {TITLES[step]}
            </h2>
            {step === 1 && <DatesStep ctx={ctx} days={days} setDays={setDays} problem={attempted === 1 ? (problem ?? validation.issues.find((i) => i.step === 1)?.message ?? null) : null} showTimes={showTimes} setShowTimes={setShowTimes} />}
            {step === 2 && <CallsStep store={store} attempted={attempted === 2} issues={callIssues.map((i) => i.message)} />}
            {step === 3 && <ReviewStep ctx={ctx} draft={draft} days={days} hasSubmitted={hasSubmitted} onEdit={go} demo={demo} />}
            {step === 3 && submitError && <Alert tone="error" title={submitError} className="mt-5" />}
          </motion.div>
        </AnimatePresence>
        <footer className="flex items-center justify-between gap-3 border-t border-line-subtle bg-subtle px-5 py-4 sm:px-8">
          <Button variant="ghost" size="lg" isDisabled={demo || submitting} leadingIcon={step > 1 ? <ArrowLeft aria-hidden /> : undefined} onPress={step === 1 ? onClose : () => go((step - 1) as Step)}>
            {closeLabel}
          </Button>
          <Button variant="primary" size="lg" isDisabled={primaryDisabled} isPending={submitting} trailingIcon={step < 3 ? <ArrowRight aria-hidden /> : undefined} onPress={pressPrimary}>
            {primaryLabel}
          </Button>
        </footer>
      </div>
      <p className="mt-4 text-center text-sm text-fg-secondary">
        {demo ? "Demonstration only. Nothing here is saved or sent." : step === 3 ? "Nothing is sent until you press Send to TranTech." : "Your answers save as you go."}
      </p>
    </section>
  );
}

function Progress({ step }: { step: Step }) {
  return (
    <ol aria-label="Progress" className="grid grid-cols-3 gap-2">
      {([1, 2, 3] as Step[]).map((n) => (
        <li key={n} aria-current={n === step ? "step" : undefined} className="min-w-0">
          <div className="h-1 overflow-hidden rounded-full bg-muted">
            <motion.div className="h-full origin-left rounded-full bg-accent" initial={false} animate={{ scaleX: n <= step ? 1 : 0 }} transition={{ duration: duration.content, ease: easeOut }} />
          </div>
          <p className={`mt-2 truncate text-sm ${n === step ? "font-medium text-fg" : "text-fg-secondary"}`}>
            <span className="sr-only">Step {n} of 3: </span>
            {n === 1 ? "Dates" : n === 2 ? "Calls" : "Confirm"}
            {n < step && <Check aria-hidden className="ml-1 inline size-3.5 text-success-text" />}
          </p>
        </li>
      ))}
    </ol>
  );
}

function DatesStep({ ctx, days, setDays, problem, showTimes, setShowTimes }: { ctx: PlanCtx; days: ClosureDays | null; setDays: (d: ClosureDays) => void; problem: string | null; showTimes: boolean; setShowTimes: (v: boolean) => void }) {
  const marks = useMemo(() => Object.fromEntries(ctx.holidays.filter((h) => !h.regionalNote).map((h) => [h.holidayDate, h.name])), [ctx.holidays]);
  const facts = days ? closedSentence(days) : null;
  const inside = days ? holidaysWithin(days, ctx.holidays) : [];
  const times = useMemo(() => [{ value: "", label: "From the start of the day" }, ...timeOptions(days?.closeAt ?? undefined)], [days?.closeAt]);
  const backTimes = useMemo(() => [{ value: "", label: "From the start of the day" }, ...timeOptions(days?.reopenAt ?? undefined)], [days?.reopenAt]);
  return (
    <div data-tour="wizard-date-selection" className="mt-2">
      <p className="text-base text-fg-secondary">Tap the first day you&apos;re closed, then the last. We start with your usual holiday dates.</p>
      <div className="mt-5">
        <RangePicker
          aria-label="Days you are closed"
          value={days ? { start: days.first, end: days.last } : null}
          onChange={(r) => setDays({ first: r.start, last: r.end, closeAt: days?.closeAt ?? null, reopenAt: days?.reopenAt ?? null })}
          minValue={ctx.today}
          marks={marks}
          defaultMonth={days?.first ?? ctx.campaign.periodStart}
        />
      </div>
      <div aria-live="polite" className="mt-5 min-h-16 rounded-lg bg-subtle px-4 py-3 text-base text-fg">
        {facts ? (
          <>
            <p className="flex items-start gap-2 font-medium"><CalendarDays aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />Closed {facts.range} ({facts.length} {facts.length === 1 ? "day" : "days"}).</p>
            <p className="mt-1 text-fg-secondary">Phones go back to normal on {facts.back}.{inside.length > 0 && <> Includes {inside.slice(0, 2).map((h) => h.name).join(", ")}{inside.length > 2 ? ` and ${inside.length - 2} more public holidays` : ""}.</>}</p>
          </>
        ) : (
          <p className="text-fg-secondary">Choose the first and last day you&apos;re closed.</p>
        )}
      </div>
      {!showTimes && days && (
        <div className="mt-3">
          <Button variant="ghost" size="sm" onPress={() => setShowTimes(true)}>Set exact closing or reopening times</Button>
        </div>
      )}
      <AnimatePresence initial={false}>
      {showTimes && (
      <motion.div key="times" {...reveal} className="overflow-hidden">
      <div className="mt-5 grid gap-4 pb-1 sm:grid-cols-2">
        <Select label="Closing" options={times} value={days?.closeAt ?? ""} isDisabled={!days} onChange={(v) => days && setDays({ ...days, closeAt: v || null })} />
        <Select label={facts ? `Reopening on ${facts.back}` : "Reopening"} options={backTimes} value={days?.reopenAt ?? ""} isDisabled={!days} onChange={(v) => days && setDays({ ...days, reopenAt: v || null })} />
      </div>
      </motion.div>
      )}
      </AnimatePresence>
      <AnimatePresence>
        {problem && (
          <motion.p role="alert" {...reveal} className="mt-4 overflow-hidden text-base font-medium text-error-text">
            {problem}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function CallsStep({ store, attempted, issues }: { store: PlanStore; attempted: boolean; issues: string[] }) {
  const { draft, setDraft } = store;
  const option = callChoiceOf(draft);
  const forward = forwardNumberOf(draft);
  const greeting = wantsGreeting(draft);
  const special = draft.greetingMode === "audio" || draft.greetingMode === "assist";
  return (
    <div className="mt-2">
      <div data-tour="wizard-call-handling">
        <p className="text-base text-fg-secondary">Choose what your callers should experience while you&apos;re away.</p>
        <ChoiceCardGroup aria-label="What happens to your calls" columns={2} className="mt-5" value={option} onChange={(v) => setDraft((d) => withCalls(d, v as CallOption, forwardNumberOf(d)))}>
          {CALL_CHOICES.map((c) => (
            <ChoiceCard key={c.value} value={c.value} title={c.title} description={c.description} icon={CALL_ICON[c.value]} />
          ))}
        </ChoiceCardGroup>
        <AnimatePresence initial={false}>
          {option === "forward" && (
            <motion.div key="forward" {...reveal} className="overflow-hidden">
              <div className="pt-5">
                <Input label="Number to forward to" type="tel" inputMode="tel" autoComplete="off" placeholder="0400 000 000" value={forward} onChange={(v) => setDraft((d) => withCalls(d, "forward", v))} errorMessage={attempted ? issues.find((m) => /number|forward|digit|phone/i.test(m)) : undefined} description="A mobile or landline that will be answered." />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence initial={false}>
        {greeting && (
          <motion.div key="greeting" {...reveal} className="overflow-hidden">
            <div data-tour="wizard-greeting" className="pt-6">
              <h3 className="text-lg font-semibold text-fg">What your callers will hear</h3>
              {special ? (
                <div className="mt-3 rounded-lg bg-subtle p-4 text-base text-fg-secondary">
                  {draft.greetingMode === "audio" ? "You've already recorded a greeting. We'll use it." : "TranTech will write your greeting and check it with you."}
                  <div className="mt-2">
                    <Button variant="ghost" size="sm" onPress={() => setDraft((d) => ({ ...d, greetingMode: "template", greetingEdited: false, greetingAudio: null }))}>Write it here instead</Button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-1 text-base text-fg-secondary">We&apos;ve written this from your dates. Change anything you like.</p>
                  <Textarea aria-label="Your greeting" rows={5} className="mt-3" value={draft.greetingText} onChange={(v) => setDraft((d) => ({ ...d, greetingText: v, greetingMode: "custom", greetingEdited: true }))} errorMessage={attempted ? issues.find((m) => /greeting/i.test(m)) : undefined} />
                  {draft.greetingEdited && (
                    <div className="mt-2">
                      <Button variant="ghost" size="sm" onPress={() => setDraft((d) => ({ ...d, greetingMode: "template", greetingEdited: false }))}>Use our suggested wording again</Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {attempted && issues.length > 0 && !issues.some((m) => /number|forward|digit|phone|greeting/i.test(m)) && (
          <motion.p role="alert" {...reveal} className="mt-4 overflow-hidden text-base font-medium text-error-text">{issues[0]}</motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

function ReviewStep({ ctx, draft, days, hasSubmitted, onEdit, demo }: { ctx: PlanCtx; draft: Draft; days: ClosureDays | null; hasSubmitted: boolean; onEdit: (s: Step) => void; demo: boolean }) {
  const closure = draft.periods.find((p) => p.kind === "closed");
  const facts = days ? closedSentence(days) : null;
  const option = callChoiceOf(draft);
  const choice = CALL_CHOICES.find((c) => c.value === option);
  const others = draft.periods.filter((p) => p.id !== closure?.id);
  const deadline = ctx.campaign.responseDeadline;
  return (
    <div data-tour="wizard-review" className="mt-2">
      <p className="text-base text-fg-secondary">{hasSubmitted ? "Check your changes, then send them to TranTech." : "Check everything, then send it to TranTech for review."}{deadline && !demo ? ` Please send by ${formatDate(deadline)}.` : ""}</p>
      <dl className="mt-5 divide-y divide-line-subtle rounded-lg border border-line">
        <Row label="When you&apos;re closed" onChange={() => onEdit(1)}>
          {facts ? (
            <>
              <p className="font-medium text-fg">{facts.range}</p>
              <p className="text-fg-secondary">Phones go back to normal on {facts.back}{closure?.endTime && closure.endTime !== "00:00" ? ` at ${timeLabel(closure.endTime)}` : ""}.</p>
              {closure?.startTime && closure.startTime !== "00:00" && <p className="text-fg-secondary">Closing at {timeLabel(closure.startTime)} on the first day.</p>}
            </>
          ) : (
            <p className="text-fg-secondary">No dates chosen.</p>
          )}
        </Row>
        <Row label="What happens to calls" onChange={() => onEdit(2)}>
          <p className="font-medium text-fg">{choice?.title ?? option}</p>
          {option === "forward" && <p className="text-fg-secondary">Calls go to {forwardNumberOf(draft)}.</p>}
        </Row>
        {wantsGreeting(draft) && (
          <Row label="Your greeting" onChange={() => onEdit(2)}>
            <p className="whitespace-pre-line text-fg-secondary">{draft.greetingMode === "audio" ? "Your recorded greeting." : draft.greetingMode === "assist" ? "TranTech will write it and check it with you." : draft.greetingText}</p>
          </Row>
        )}
        {others.length > 0 && (
          <Row label="Also on this request">
            <ul className="space-y-1 text-fg-secondary">{others.map((p) => <li key={p.id}>{arrangementTitle(p, ctx.holidays)}: {describeArrangement(p).when}</li>)}</ul>
          </Row>
        )}
      </dl>
    </div>
  );
}

function Row({ label, onChange, children }: { label: string; onChange?: () => void; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-4 sm:px-5">
      <div className="min-w-0">
        <dt className="text-sm text-fg-secondary">{label}</dt>
        <dd className="mt-1 text-base">{children}</dd>
      </div>
      {onChange && <Button variant="ghost" size="sm" onPress={onChange}>Change<span className="sr-only"> {label.toLowerCase()}</span></Button>}
    </div>
  );
}

function Sent({ reference, onDone }: { reference: string; onDone: () => void }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <section aria-labelledby="sent-title" className="mx-auto flex w-full max-w-xl flex-col items-center rounded-xl border border-line bg-surface px-6 py-12 text-center shadow-card">
      <svg viewBox="0 0 52 52" className="size-16" aria-hidden>
        <motion.circle cx="26" cy="26" r="24" fill="none" strokeWidth="3" className="stroke-success-text" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: duration.success, ease: easeOut }} />
        <motion.path d="M15 27l8 8 14-16" fill="none" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="stroke-success-text" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: duration.content, delay: 0.2, ease: easeOut }} />
      </svg>
      <motion.h2 id="sent-title" ref={ref} tabIndex={-1} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="mt-5 text-2xl font-semibold text-fg outline-none">
        Sent to TranTech
      </motion.h2>
      <p className="mt-2 max-w-[40ch] text-base text-fg-secondary">We&apos;ll review your arrangements and set up your phones. You can follow progress under Requests.</p>
      <p className="mt-4 text-sm text-fg-secondary">Reference <strong className="font-semibold text-fg">{reference}</strong></p>
      <Button variant="primary" size="lg" className="mt-8" onPress={onDone}>Done</Button>
    </section>
  );
}
