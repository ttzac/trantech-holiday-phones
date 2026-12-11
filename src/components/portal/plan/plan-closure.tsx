"use client";

import { ArrowLeft, ArrowRight, CalendarPlus, Check, Clock, DoorClosed, DoorOpen, MessageSquareText, PhoneForwarded, Voicemail, Wand2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SaveState } from "@/app/portal/draft-sync";
import { renderedGreeting, type GreetingCtx } from "@/components/shared/arrangement-editors/greeting-editor";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { Input } from "@/components/ui/input";
import { RangePicker } from "@/components/ui/range-picker";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { duration, easeOut, listItem, reveal, spring, stepTransition, stepVariants } from "@/lib/motion";
import { arrangementTitle, describeArrangement, timeOptions, timeLabel } from "@/lib/portal/arrangements";
import type { HolidayOption } from "@/lib/portal/presets";
import { MAX_PERIODS, validateForSubmit, type CallOption, type Draft, type Period } from "@/lib/portal/schema";
import { addDays, formatDate } from "@/lib/time";
import {
  CALL_CHOICES,
  callProblems,
  closedSentence,
  closuresOf,
  commitWorking,
  daysFromPeriod,
  holidaysWithin,
  newWorking,
  periodFromDays,
  removeClosure,
  wantsGreetingFor,
  workingFrom,
  workingProblem,
  type ClosureDays,
  type Working,
} from "./plan-logic";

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
  /** What the autosave is doing, so "saved" is only ever said when it is true. */
  saveState: SaveState;
  retrySave: () => void;
  /** Stops pending autosaves and returns exactly what will be sent. */
  beginSubmit: () => Draft;
  finishSubmit: (draftVersion?: number) => void;
};

export type SubmitInfo = { revisionNumber: number; submittedAt: string; draft: Draft; responseStatus: string; implementationStatus: string };

/** 1 dates, 2 calls, 3 the review of every closure (where the customer sends, or plans another). */
export type Step = 1 | 2 | 3;
const TITLES: Record<Step, string> = { 1: "When are you closed?", 2: "What happens to your calls?", 3: "Confirm your arrangements" };
const CALL_ICON: Record<string, ReactNode> = { greeting_voicemail: <Voicemail aria-hidden />, greeting_only: <MessageSquareText aria-hidden />, forward: <PhoneForwarded aria-hidden />, recommend: <Wand2 aria-hidden /> };
const CALLS_TITLE: Record<string, string> = Object.fromEntries(CALL_CHOICES.map((c) => [c.value, c.title]));

const newId = () => crypto.randomUUID();
const newKey = () => crypto.randomUUID();
/** "Thu 17 Dec 2026": short enough to sit side by side, with the year so nothing is ambiguous. */
const shortDay = (d: string) => new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${d}T12:00:00Z`)).replace(",", "");
const plainRange = (first: string, last: string) => (first === last ? formatDate(first, { weekday: false }) : `${formatDate(first, { weekday: false })} to ${formatDate(last, { weekday: false })}`);

type SaveLineState = "saved" | "saving" | "failed";

/** The draft as one closure would see it, so its suggested greeting is worded for that closure's dates and choice alone. */
function draftForGreeting(draft: Draft, w: Working): Draft {
  const base = w.days ? periodFromDays(w.days, { id: w.id, label: w.label, holidayId: w.holidayId }) : null;
  return { ...draft, periods: base ? [{ ...base, calls: { option: w.option, forwardNumber: w.forwardNumber, instructions: "" } }] : [], callOption: w.option, forwardNumber: w.forwardNumber, templateId: null };
}

/**
 * The one way to arrange closures: dates, then what callers experience, then a review of everything with
 * one plain question: do you need another closure? Yes repeats the same two steps for the next closure;
 * No sends everything together. A closure being planned lives only in this component until step two is done,
 * so an unfinished one can never be saved or sent; finished closures live on the autosaved draft, so leaving
 * or refreshing loses nothing. Sending is explicit and safe to repeat.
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
  const { draft, setDraft } = store;
  const closures = closuresOf(draft);
  const [working, setWorking] = useState<Working | null>(() => {
    const existing = closuresOf(draft);
    if (demo) return existing[0] ? workingFrom(draft, existing[0]) : null;
    return existing.length ? null : newWorking(draft, ctx.campaign, ctx.today, newId);
  });
  const [stepState, setStepState] = useState<Step>(() => (closuresOf(draft).length ? 3 : 1));
  const step = forcedStep ?? stepState;
  const [dir, setDir] = useState(1);
  const [attempted, setAttempted] = useState<Step | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ reference: string } | null>(null);
  const [awaitingSave, setAwaitingSave] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const submittingRef = useRef(false);
  const keyRef = useRef(newKey());
  const heading = useRef<HTMLHeadingElement>(null);
  const focusPending = useRef(false);

  useEffect(() => onStep?.(step), [step, onStep]);

  // The closure being planned, with its greeting following the dates until the customer writes their own.
  const suggested = useMemo(() => (working ? renderedGreeting(draftForGreeting(draft, working), gctx) : ""), [draft, working, gctx]);
  const effective = useMemo<Working | null>(() => (working && working.greeting && !working.greeting.edited && suggested ? { ...working, greeting: { text: suggested, edited: false } } : working), [working, suggested]);

  const validation = useMemo(
    () => validateForSubmit(draft, { timezone: ctx.timezone, campaignStart: ctx.campaign.periodStart, campaignEnd: ctx.campaign.periodEnd, today: ctx.today, allowedLocationIds: ctx.locationIds, allowedPhoneSystemIds: ctx.phoneSystemIds }),
    [draft, ctx],
  );
  const datesProblem = working ? workingProblem(working, draft, ctx) : null;
  const calls = effective ? callProblems(effective) : {};
  const closureNumber = working ? (working.mode === "create" ? closures.length + 1 : closures.findIndex((c) => c.id === working.id) + 1) : 0;
  const several = closures.length + (working?.mode === "create" ? 1 : 0) > 1;

  // Autosave state, in the customer's words. "Saved" is only said once the save really finished.
  const saveFailed = store.saveState === "error" || store.saveState === "offline";
  const saveLine: SaveLineState = saveFailed ? "failed" : (awaitingSave && store.saveState !== "saved") || store.saveState === "saving" ? "saving" : "saved";

  function go(to: Step) {
    setDir(to > step ? 1 : -1);
    focusPending.current = !demo;
    setAttempted(null);
    setStepState(to);
  }

  function say(text: string) {
    setAnnounce("");
    window.setTimeout(() => setAnnounce(text), 30);
  }

  function continueFromDates() {
    if (!working || datesProblem) {
      setAttempted(1);
      return;
    }
    go(2);
  }

  /** Finishing step two is what saves the closure: only now does it join the draft. */
  function continueFromCalls() {
    if (!effective) return;
    if (Object.keys(calls).length) {
      setAttempted(2);
      return;
    }
    const finished = effective;
    setDraft((d) => commitWorking(d, finished));
    setAwaitingSave(true);
    setWorking(null);
    setNotice(null);
    say("Your closure is saved.");
    go(3);
  }

  function another() {
    if (demo || draft.periods.length >= MAX_PERIODS) return;
    setWorking(newWorking(draft, ctx.campaign, ctx.today, newId));
    setNotice(null);
    setSubmitError(null);
    say("Let's plan your next closure.");
    go(1);
  }

  function change(p: Period) {
    if (demo) return;
    setWorking(workingFrom(draft, p, renderedGreeting(draftForGreeting(draft, workingFrom(draft, p)), gctx)));
    setRemoving(null);
    setNotice(null);
    go(1);
  }

  /** Leaves the closure being planned or changed without touching anything already saved. */
  function cancelWorking() {
    const wasNew = working?.mode === "create";
    setWorking(null);
    if (closures.length === 0) {
      onClose();
      return;
    }
    setNotice(wasNew ? "Your other arrangements are still saved." : null);
    say(wasNew ? "Your other arrangements are still saved." : "Changes discarded.");
    go(3);
  }

  function confirmRemove(id: string) {
    const gone = draft.periods.find((p) => p.id === id);
    const next = removeClosure(draft, id);
    setDraft(() => next);
    setAwaitingSave(true);
    setRemoving(null);
    setNotice(null);
    say(gone ? `Closure ${plainRange(daysFromPeriod(gone).first, daysFromPeriod(gone).last)} removed.` : "Closure removed.");
    if (closuresOf(next).length === 0) {
      // Nothing left to send: start again at the beginning rather than showing an empty review.
      setWorking(newWorking(next, ctx.campaign, ctx.today, newId));
      go(1);
    } else {
      window.setTimeout(() => heading.current?.focus(), 0);
    }
  }

  async function send() {
    if (demo || submittingRef.current) return;
    if (validation.issues.length) {
      // Take the customer to the closure and step that needs attention, instead of leaving Send dead.
      const issue = validation.issues[0];
      const at = /^periods\.(\d+)\./.exec(issue.path);
      const p = at ? draft.periods[Number(at[1])] : undefined;
      if (p && p.kind === "closed") {
        setWorking(workingFrom(draft, p, renderedGreeting(draftForGreeting(draft, workingFrom(draft, p)), gctx)));
        go(issue.step === 1 ? 1 : 2);
        setAttempted(issue.step === 1 ? 1 : 2);
      } else {
        setSubmitError(issue.message);
      }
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
      if (res.status === 422) setSubmitError("Something still needs your attention. Check your closures and try again. Your arrangements are still saved.");
      else if (body.reason === "unchanged") setSubmitError("Your request has already been received. Nothing has changed since then.");
      else if (res.status === 401) setSubmitError("Your session has ended. Open the link from your email again. Your arrangements are saved.");
      else setSubmitError("We couldn't send your request. Your arrangements are still saved.");
    } catch {
      setSubmitError("We couldn't send your request. Your arrangements are still saved.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  if (sent) return <Sent reference={sent.reference} onDone={onClose} />;

  const onDatesOrCalls = step !== 3;
  const leftLabel = step === 2 ? "Back" : closures.length > 0 ? (working?.mode === "create" ? "Cancel this additional closure" : "Cancel") : "Close";
  const rightLabel = step === 1 ? "Continue" : "Continue to review";
  const pressRight = () => (step === 1 ? continueFromDates() : continueFromCalls());
  const pressLeft = () => (step === 2 ? go(1) : cancelWorking());

  return (
    <section aria-labelledby="plan-title" className="mx-auto w-full max-w-3xl">
      <p role="status" className="sr-only">{announce}</p>
      <Progress step={step} closure={several && onDatesOrCalls ? closureNumber : null} />
      <div className="mt-6 overflow-hidden rounded-xl border border-line bg-surface shadow-card">
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div
            key={step}
            custom={dir}
            variants={stepVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={stepTransition}
            className="p-5 sm:p-8"
            onAnimationComplete={() => {
              // Focus the new step's heading once it has actually mounted, so keyboard and screen-reader users land in the right place.
              if (focusPending.current) {
                focusPending.current = false;
                heading.current?.focus();
              }
            }}
          >
            <h2 id="plan-title" ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-fg outline-none sm:text-3xl">
              {TITLES[step]}
            </h2>
            {step === 1 && working && (
              <>
                {working.mode === "create" && closures.length > 0 && <SavedLine state={saveLine} onRetry={store.retrySave} />}
                <DatesStep ctx={ctx} days={working.days} setDays={(d) => setWorking((w) => (w ? { ...w, days: d } : w))} problem={attempted === 1 ? datesProblem : null} />
              </>
            )}
            {step === 2 && effective && <CallsStep working={effective} setWorking={(u) => setWorking((w) => (w ? u(w) : w))} attempted={attempted === 2} problems={calls} />}
            {step === 3 && (
              <ReviewStep
                ctx={ctx}
                draft={draft}
                hasSubmitted={hasSubmitted}
                demo={demo}
                notice={notice}
                saveLine={saveLine}
                onRetry={store.retrySave}
                removing={removing}
                onAskRemove={setRemoving}
                onRemove={confirmRemove}
                onChange={change}
                onAnother={another}
                onSend={() => void send()}
                submitting={submitting}
                error={submitError}
              />
            )}
          </motion.div>
        </AnimatePresence>
        {onDatesOrCalls && (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle bg-subtle px-5 py-4 sm:px-8">
            <Button variant="ghost" size="lg" isDisabled={demo} leadingIcon={step === 2 ? <ArrowLeft aria-hidden /> : undefined} onPress={pressLeft}>
              {leftLabel}
            </Button>
            <Button variant="primary" size="lg" isDisabled={demo} trailingIcon={<ArrowRight aria-hidden />} onPress={pressRight}>
              {rightLabel}
            </Button>
          </footer>
        )}
      </div>
      <p className="mt-4 text-center text-sm text-fg-secondary">
        {demo ? "Demonstration only. Nothing here is saved or sent." : step === 3 ? "Nothing is sent until you press Send to TranTech." : "Your finished closures are saved as you go."}
      </p>
    </section>
  );
}

function Progress({ step, closure }: { step: Step; closure: number | null }) {
  return (
    <div>
      {closure !== null && closure > 0 && (
        <p className="mb-2 text-sm font-medium text-fg-secondary">
          Closure {closure} · Step {step} of 3
        </p>
      )}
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
    </div>
  );
}

/** Whether the closures already on the request are really saved. Only says so once the autosave has finished. */
function SavedLine({ state, onRetry }: { state: SaveLineState; onRetry: () => void }) {
  if (state === "failed") {
    return (
      <p role="alert" className="mt-2 flex flex-wrap items-center gap-x-2 text-base font-medium text-error-text">
        We couldn&apos;t save your changes. Your information is still here. Please try again.
        <Button variant="ghost" size="sm" onPress={onRetry}>
          Try again
        </Button>
      </p>
    );
  }
  return <p className="mt-2 text-base text-fg-secondary">{state === "saved" ? "Your previous arrangements are safely saved." : "Saving your previous arrangements…"}</p>;
}

function DatesStep({ ctx, days, setDays, problem }: { ctx: PlanCtx; days: ClosureDays | null; setDays: (d: ClosureDays) => void; problem: string | null }) {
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
      <div aria-live="polite" className="mt-5">
        {days && facts ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <EdgeCard
                icon={<DoorClosed aria-hidden />}
                label="Closing"
                date={formatDate(days.first, { weekday: true })}
                time={<Select aria-label="Closing time" icon={<Clock aria-hidden />} options={times} value={days.closeAt ?? ""} onChange={(v) => setDays({ ...days, closeAt: v || null })} />}
              />
              <EdgeCard
                icon={<DoorOpen aria-hidden />}
                label="Reopening"
                date={facts.back}
                time={<Select aria-label="Reopening time" icon={<Clock aria-hidden />} options={backTimes} value={days.reopenAt ?? ""} onChange={(v) => setDays({ ...days, reopenAt: v || null })} />}
              />
            </div>
            <p className="mt-3 text-sm text-fg-secondary">
              {facts.length} {facts.length === 1 ? "day" : "days"} closed.
              {inside.length > 0 && <> Includes {inside.slice(0, 2).map((h) => h.name).join(", ")}{inside.length > 2 ? ` and ${inside.length - 2} more public holidays` : ""}.</>}
            </p>
          </>
        ) : (
          <p className="rounded-lg bg-subtle px-4 py-3 text-base text-fg-secondary">Choose the first and last day your business will be closed.</p>
        )}
      </div>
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

function EdgeCard({ icon, label, date, time }: { icon: ReactNode; label: string; date: string; time: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2 text-sm font-medium text-fg-secondary">
        <span className="grid size-8 place-items-center rounded-lg bg-accent-soft text-accent-text [&>svg]:size-[18px]">{icon}</span>
        {label}
      </div>
      <p className="mt-3 text-lg font-semibold text-fg">{date}</p>
      <div className="mt-3">{time}</div>
    </div>
  );
}

function CallsStep({ working, setWorking, attempted, problems }: { working: Working; setWorking: (u: (w: Working) => Working) => void; attempted: boolean; problems: { forwardNumber?: string; greeting?: string } }) {
  const option = working.option;
  const greeting = wantsGreetingFor(option);
  return (
    <div className="mt-2">
      <div data-tour="wizard-call-handling">
        <p className="text-base text-fg-secondary">Choose what your callers should experience while your business is closed.</p>
        {working.days && <p className="mt-2 text-base font-medium text-fg">For {plainRange(working.days.first, working.days.last)}</p>}
        <ChoiceCardGroup aria-label="What happens to your calls" columns={2} className="mt-5" value={option} onChange={(v) => setWorking((w) => ({ ...w, option: v as CallOption, forwardNumber: v === "forward" ? w.forwardNumber : "" }))}>
          {CALL_CHOICES.map((c) => (
            <ChoiceCard key={c.value} value={c.value} title={c.title} description={c.description} icon={CALL_ICON[c.value]} />
          ))}
        </ChoiceCardGroup>
        <AnimatePresence initial={false}>
          {option === "forward" && (
            <motion.div key="forward" {...reveal} className="overflow-hidden">
              <div className="pt-5">
                <Input
                  label="Number to forward to"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="0400 000 000"
                  value={working.forwardNumber}
                  onChange={(v) => setWorking((w) => ({ ...w, forwardNumber: v }))}
                  errorMessage={attempted ? problems.forwardNumber : undefined}
                  description="A mobile or landline that will be answered."
                />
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
              {working.greeting === null ? (
                <div className="mt-3 rounded-lg bg-subtle p-4 text-base text-fg-secondary">
                  Your earlier greeting for this request will be used.
                  <div className="mt-2">
                    <Button variant="ghost" size="sm" onPress={() => setWorking((w) => ({ ...w, greeting: { text: "", edited: false } }))}>
                      Write a greeting for this closure instead
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-1 text-base text-fg-secondary">We&apos;ve written this from your dates. Change anything you like.</p>
                  <Textarea aria-label="Your greeting" rows={5} className="mt-3" value={working.greeting.text} onChange={(v) => setWorking((w) => ({ ...w, greeting: { text: v, edited: true } }))} errorMessage={attempted ? problems.greeting : undefined} />
                  {working.greeting.edited && (
                    <div className="mt-2">
                      <Button variant="ghost" size="sm" onPress={() => setWorking((w) => ({ ...w, greeting: { text: "", edited: false } }))}>
                        Use our suggested wording again
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ReviewStep({
  ctx,
  draft,
  hasSubmitted,
  demo,
  notice,
  saveLine,
  onRetry,
  removing,
  onAskRemove,
  onRemove,
  onChange,
  onAnother,
  onSend,
  submitting,
  error,
}: {
  ctx: PlanCtx;
  draft: Draft;
  hasSubmitted: boolean;
  demo: boolean;
  notice: string | null;
  saveLine: SaveLineState;
  onRetry: () => void;
  removing: string | null;
  onAskRemove: (id: string | null) => void;
  onRemove: (id: string) => void;
  onChange: (p: Period) => void;
  onAnother: () => void;
  onSend: () => void;
  submitting: boolean;
  error: string | null;
}) {
  const closures = closuresOf(draft);
  const others = draft.periods.filter((p) => p.kind !== "closed");
  const deadline = ctx.campaign.responseDeadline;
  const full = draft.periods.length >= MAX_PERIODS;
  return (
    <div data-tour="wizard-review" className="mt-2">
      <p className="text-base text-fg-secondary">
        {hasSubmitted ? "Check your changes, then send them to TranTech." : "Check everything before sending your request to TranTech."}
        {deadline && !demo ? ` Please send by ${formatDate(deadline)}.` : ""}
      </p>
      {notice ? <p className="mt-2 text-base text-fg-secondary">{notice}</p> : !demo && <SavedLine state={saveLine} onRetry={onRetry} />}
      <ol aria-label="Your closures" className="mt-5 divide-y divide-line-subtle rounded-lg border border-line">
        <AnimatePresence initial={false}>
          {closures.map((p, i) => (
            <motion.li key={p.id} {...listItem} className="overflow-hidden">
              <ClosureSummary p={p} index={i} total={closures.length} draft={draft} demo={demo} removing={removing === p.id} onChange={() => onChange(p)} onAskRemove={() => onAskRemove(p.id)} onCancelRemove={() => onAskRemove(null)} onRemove={() => onRemove(p.id)} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      {others.length > 0 && (
        <div className="mt-4 text-base">
          <p className="text-sm text-fg-secondary">Also on this request</p>
          <ul className="mt-1 space-y-1 text-fg-secondary">
            {others.map((p) => (
              <li key={p.id}>
                {arrangementTitle(p, ctx.holidays)}: {describeArrangement(p).when}
              </li>
            ))}
          </ul>
        </div>
      )}
      <section data-tour="wizard-another" aria-labelledby="another-title" className="mt-8 border-t border-line pt-8">
        <h3 id="another-title" className="text-xl font-semibold tracking-tight text-fg">
          Do you need to plan another closure?
        </h3>
        <p className="mt-1 text-base text-fg-secondary">You can arrange another holiday or closure now and send everything together.</p>
        {error && <Alert tone="error" title={error} className="mt-4" />}
        <div className="mt-5 flex flex-col gap-3">
          <Button variant="outline" size="lg" className="h-auto min-h-16 w-full justify-start gap-4 px-5 py-4 text-left" leadingIcon={<CalendarPlus aria-hidden />} trailingIcon={<ArrowRight aria-hidden />} isDisabled={demo || full || submitting} onPress={onAnother}>
            <span className="flex min-w-0 flex-1 flex-col items-start">
              <span className="text-base font-semibold">Yes, plan another closure</span>
              <span className="text-sm font-normal text-fg-secondary">{full ? "One request holds up to 12 arrangements. Send this one first." : "Choose another set of dates."}</span>
            </span>
          </Button>
          <Button variant="primary" size="lg" className="h-auto min-h-16 w-full justify-start gap-4 px-5 py-4 text-left" isDisabled={demo} isPending={submitting} onPress={onSend}>
            <span className="flex min-w-0 flex-1 flex-col items-start">
              <span className="text-base font-semibold">{submitting ? "Sending…" : "No, send to TranTech"}</span>
              <span className="text-sm font-normal opacity-90">Send all your arrangements together.</span>
            </span>
          </Button>
        </div>
      </section>
    </div>
  );
}

function ClosureSummary({
  p,
  index,
  total,
  draft,
  demo,
  removing,
  onChange,
  onAskRemove,
  onCancelRemove,
  onRemove,
}: {
  p: Period;
  index: number;
  total: number;
  draft: Draft;
  demo: boolean;
  removing: boolean;
  onChange: () => void;
  onAskRemove: () => void;
  onCancelRemove: () => void;
  onRemove: () => void;
}) {
  const days = daysFromPeriod(p);
  const facts = closedSentence(days);
  const option = p.calls?.option ?? draft.callOption ?? "greeting_voicemail";
  const forward = p.calls ? p.calls.forwardNumber : draft.forwardNumber;
  const own = p.calls?.greetingText;
  const greeting = !wantsGreetingFor(option)
    ? null
    : own !== undefined
      ? own
      : draft.greetingMode === "audio"
        ? "Your recorded greeting."
        : draft.greetingMode === "assist"
          ? "TranTech will write it and check it with you."
          : draft.greetingText;
  const label = plainRange(days.first, days.last);
  const single = days.first === days.last;
  return (
    <div className="px-4 py-5 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-fg-secondary">{total > 1 ? `Closure ${index + 1}` : "Your closure"}</p>
        {!removing && (
          <div className="-my-1 -mr-2 flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="sm" isDisabled={demo} onPress={onChange}>
              Change<span className="sr-only"> closure {label}</span>
            </Button>
            <Button variant="ghost" size="sm" isDisabled={demo} onPress={onAskRemove}>
              Remove<span className="sr-only"> closure {label}</span>
            </Button>
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2">
        <div>
          <p className="text-xs font-medium text-fg-secondary">{single ? "Closed on" : "Closed from"}</p>
          <p className="text-lg font-semibold tabular-nums text-fg">{shortDay(days.first)}</p>
          {days.closeAt && <p className="text-sm text-fg-secondary">From {timeLabel(days.closeAt)}</p>}
        </div>
        {!single && (
          <>
            <ArrowRight aria-hidden className="mb-2 size-4 shrink-0 text-fg-secondary" />
            <div>
              <p className="text-xs font-medium text-fg-secondary">Last closed day</p>
              <p className="text-lg font-semibold tabular-nums text-fg">{shortDay(days.last)}</p>
            </div>
          </>
        )}
        <p className="mb-1 ml-auto rounded-full bg-subtle px-3 py-1 text-sm font-medium tabular-nums text-fg">
          {facts.length} {facts.length === 1 ? "day" : "days"} closed
        </p>
      </div>
      <p className="mt-2 text-sm text-fg-secondary">
        Phones go back to normal on {shortDay(addDays(days.last, 1))}
        {days.reopenAt ? ` at ${timeLabel(days.reopenAt)}` : ""}.
      </p>
      <div className="mt-4 rounded-lg bg-subtle px-4 py-3">
        <p className="text-xs font-medium text-fg-secondary">While you&apos;re closed</p>
        <p className="mt-0.5 text-base font-medium text-fg">{CALLS_TITLE[option] ?? option}</p>
        {option === "forward" && <p className="text-fg-secondary">Calls go to {forward}.</p>}
        {greeting && <p className="mt-1 line-clamp-3 whitespace-pre-line text-fg-secondary">{greeting}</p>}
      </div>
      <AnimatePresence initial={false}>
        {removing && (
          <motion.div {...reveal} className="overflow-hidden">
            <div role="group" aria-label={`Remove closure ${label}`} className="mt-4 rounded-lg bg-subtle p-4">
              <p className="text-base font-medium text-fg">Remove this closure from your request?</p>
              <p className="text-fg-secondary">{label}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="danger" size="md" onPress={onRemove}>
                  Remove closure<span className="sr-only"> {label}</span>
                </Button>
                <Button variant="ghost" size="md" onPress={onCancelRemove}>
                  Keep it
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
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
      <p className="mt-4 text-sm text-fg-secondary">
        Reference <strong className="font-semibold text-fg">{reference}</strong>
      </p>
      <Button variant="primary" size="lg" className="mt-8" onPress={onDone}>
        Done
      </Button>
    </section>
  );
}
