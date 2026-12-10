"use client";

import { ChevronDown, CircleAlert, Layers, ListChecks, LoaderCircle } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState, type MutableRefObject } from "react";
import { RequestSummary } from "@/components/portal/summary";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CallsEditor } from "@/components/shared/arrangement-editors/calls-editor";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { CALL_OPTIONS, CALL_OPTION_LABELS, draftNeedsGreeting, validateForSubmit, type CallOption, type Draft, type Period, type ValidationIssue } from "@/lib/portal/schema";
import { describePeriod } from "@/lib/portal/presets";
import { formatShortDate } from "@/lib/time";
import { cx } from "@/utils/cx";
import { portalAudioUrl } from "../greeting-audio";
import type { FlowCtx } from "../types";
import type { PortalDraftSync } from "../use-draft";

export type ReviewTarget = { kind: "dates"; periodId?: string } | { kind: "calls" } | { kind: "greeting" };

/** Which editor fixes a validation issue. Scope is answered right inside the review, so it has no target. */
export function issueTarget(issue: ValidationIssue, draft: Draft): ReviewTarget | null {
  if (issue.path === "scope") return null;
  if (issue.path === "callOption" || issue.path === "forwardNumber" || issue.path === "callInstructions") return { kind: "calls" };
  if (issue.path.startsWith("greeting")) return { kind: "greeting" };
  const m = /^periods\.(\d+)/.exec(issue.path);
  return { kind: "dates", periodId: m ? draft.periods[Number(m[1])]?.id : undefined };
}

function queueUnsentReminder(revisionNumber: number) {
  void fetch("/api/portal/review-reminder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ revisionNumber }),
    keepalive: true,
  }).catch(() => {});
}

const callOptions = CALL_OPTIONS.map((option) => ({ value: option, label: CALL_OPTION_LABELS[option] }));

const newId = () => crypto.randomUUID();
export const newIdempotencyKey = newId;

/**
 * One place to check everything and send it: the summary (each section can be edited in its own dialog),
 * anything still missing, and the final send. Nothing is sent until the client presses the button.
 */
export function ReviewDialog({
  sync,
  ctx,
  reference,
  hasSubmitted,
  revisionNumber,
  idemRef,
  validationCtx,
  stage,
  setStage,
  onAddDates,
  onClose,
  onEdit,
  onSubmitted,
}: {
  sync: PortalDraftSync;
  ctx: FlowCtx;
  reference: string;
  hasSubmitted: boolean;
  revisionNumber: number;
  /** Held by the parent so a retry after a dropped connection reuses the same key. */
  idemRef: MutableRefObject<string>;
  validationCtx: Parameters<typeof validateForSubmit>[1];
  stage: "phones" | "send";
  setStage: (stage: "phones" | "send") => void;
  onAddDates: () => void;
  onClose: () => void;
  onEdit: (target: ReviewTarget) => void;
  onSubmitted: (info: { revisionNumber: number; submittedAt: string; draft: Draft; responseStatus: string; implementationStatus: string }) => void;
}) {
  const { draft, setDraft, draftRef, versionRef, conflict, cancelPendingSave, loadLatest, keepMine } = sync;
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<ValidationIssue[]>([]);
  const [noteOpen, setNoteOpen] = useState(() => draft.notes.trim().length > 0);
  const noteId = useId();
  const scopeLabelId = useId();
  const reduceMotion = useReducedMotion();
  const [chooseDate, setChooseDate] = useState(false);
  const submittingRef = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  const phoneGuide = useRef<HTMLDivElement>(null);

  useEffect(() => {
    stageHeading.current?.focus();
  }, [stage, leaving]);

  useEffect(() => {
    if (submitting) return;
    const handlePageHide = () => queueUnsentReminder(revisionNumber);
    window.addEventListener("pagehide", handlePageHide);
    return () => window.removeEventListener("pagehide", handlePageHide);
  }, [revisionNumber, submitting]);

  function leave() {
    queueUnsentReminder(revisionNumber);
    onClose();
  }

  const changing = draft.operation !== null && draft.operation !== "normal";
  const live = useMemo(() => validateForSubmit(draft, validationCtx).issues, [draft, validationCtx]);
  const issues = live;
  const multiSite = ctx.locations.length + ctx.phoneSystems.length > 1;
  const scopeIssue = issues.find((i) => i.path === "scope")?.message ?? null;
  const phoneIssue = issues.find((i) => i.step === 2 || i.step === 3 || i.path === "scope");
  const phoneStep = changing && stage === "phones";

  function continueToSend() {
    if (phoneIssue) {
      setShowGuide(true);
      phoneGuide.current?.focus();
      phoneGuide.current?.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "instant" : "smooth" });
      return;
    }
    setStage("send");
  }

  function setPeriodCalls(id: string, calls: Period["calls"]) {
    setDraft((d) => ({ ...d, periods: d.periods.map((p) => p.id === id ? { ...p, calls } : p) }));
  }

  async function submit() {
    if (submittingRef.current || issues.length) return;
    submittingRef.current = true;
    const sending = draftRef.current;
    cancelPendingSave();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/portal/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: sending, idempotencyKey: idemRef.current }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) {
        if (typeof body.draftVersion === "number") versionRef.current = body.draftVersion;
        idemRef.current = newId();
        onSubmitted({ revisionNumber: body.revisionNumber, submittedAt: body.submittedAt, draft: sending, responseStatus: body.responseStatus, implementationStatus: body.implementationStatus });
        return;
      }
      if (res.status === 422 && Array.isArray(body.issues)) {
        setServerIssues(body.issues);
        setSubmitError("Some answers still need attention. Fix them and try submitting again. Nothing was lost.");
      } else if (body.reason === "unchanged") {
        setSubmitError("Nothing has changed since your last submission.");
      } else if (res.status === 401) {
        setSubmitError("Your session has ended. Open the link from your email again. Your answers are saved.");
      } else {
        setSubmitError("We couldn't send your request. Nothing was lost. Check your connection and try again.");
      }
    } catch {
      setSubmitError("We couldn't reach TranTech. Nothing was lost. Check your connection and press Send again.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const sendLabel = submitting ? "Submitting…" : draft.operation === "normal" ? "Confirm no changes needed" : "Submit request";
  const shownIssues = issues.length ? issues : serverIssues;

  return (
    <Modal
      isOpen
      onOpenChange={(o) => !o && !submitting && setLeaving((v) => !v)}
      size="lg"
      title={leaving ? "Leave without sending?" : phoneStep ? "What should happen to your calls?" : "Review your arrangements"}
      description={leaving ? undefined : changing ? phoneStep ? "Step 2 of 3 · Choose how incoming calls are handled." : "Step 3 of 3 · Check your details before submitting." : "Confirm that your phone service should stay as usual."}
      footer={() => leaving ? (
        <>
          <Button variant="ghost" onPress={leave}>Leave for now</Button>
          <Button variant="primary" onPress={() => setLeaving(false)}>Keep reviewing</Button>
        </>
      ) : (
        <>
          <Button variant="ghost" size="lg" isDisabled={submitting} onPress={() => phoneStep && draft.periods.length ? onEdit({ kind: "dates", periodId: draft.periods[draft.periods.length - 1].id }) : stage === "send" && changing ? setStage("phones") : setLeaving(true)}>
            {changing ? "Back" : "Close"}
          </Button>
          {phoneStep ? (
            <Button variant="primary" size="lg" isDisabled={Boolean(conflict)} onPress={continueToSend}>Continue to review</Button>
          ) : (
            <Button variant="primary" size="lg" isDisabled={submitting || Boolean(conflict) || issues.length > 0} onPress={submit} leadingIcon={submitting ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden /> : undefined}>
              {sendLabel}
            </Button>
          )}
        </>
      )}
    >
      {leaving ? (
        <div className="flex flex-col gap-item py-item">
          <h2 ref={stageHeading} tabIndex={-1} className="text-xl font-semibold outline-none">TranTech is still waiting for your request</h2>
          <p className="text-base text-fg-secondary">Return to your draft on the calendar to finish request {reference}.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-group">
          <motion.div key={phoneStep ? "phones" : "send"} initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.2 }} className="flex flex-col gap-group">
            <h2 ref={stageHeading} tabIndex={-1} className="sr-only">{phoneStep ? "Call handling" : hasSubmitted ? "Review changes to your request" : "Review before submitting"}</h2>
            {ctx.campaign.responseDeadline && <p className="text-sm text-fg-secondary">Please send it by {formatShortDate(ctx.campaign.responseDeadline)}.</p>}
            {conflict && (
              <Alert
                tone="warning"
                title="This request was changed in another window"
                actions={
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onPress={loadLatest}>
                      Load latest version
                    </Button>
                    <Button variant="ghost" size="sm" onPress={keepMine}>
                      Keep my version
                    </Button>
                  </div>
                }
              >
                <p>To avoid overwriting newer answers, load the latest version before sending.</p>
              </Alert>
            )}

            {!changing && (
              <Alert tone="info" title={`You're telling us ${ctx.businessName} doesn't need any changes`}>
                Choose “Confirm no changes needed” to let us know. Your phones stay exactly as they are. If something does need to change, go back and add your dates.
              </Alert>
            )}

            {!phoneStep && shownIssues.length > 0 && (
              <div role="alert" className="rounded-md bg-error-soft p-4 ring-1 ring-inset ring-error-border">
                <p className="flex items-center gap-2 text-base font-medium text-error-text">
                  <CircleAlert size={16} aria-hidden /> {shownIssues.length === 1 ? "One thing to fix before sending" : `${shownIssues.length} things to fix before sending`}
                </p>
                <ul className="mt-2 flex flex-col gap-1">
                  {shownIssues.map((i) => {
                    const target = issueTarget(i, draft);
                    return (
                      <li key={`${i.path}|${i.message}`} className="text-base text-fg">
                        {target ? (
                          <button type="button" onClick={() => onEdit(target)} className="text-left underline underline-offset-2 outline-none focus-visible:shadow-focus">
                            {i.message}
                          </button>
                        ) : (
                          i.message
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {!phoneStep && <RequestSummary
              draft={{ ...draft, contactName: "", contactEmail: "", contactPhone: "", notes: "" }}
              ctx={ctx}
              onEdit={(s) => s === 2 ? setStage("phones") : s === 1 && draft.periods.length > 1 ? setChooseDate(true) : onEdit(s === 1 ? { kind: "dates" } : { kind: "greeting" })}
              audioSrc={draft.greetingAudio ? portalAudioUrl(draft.greetingAudio.id) : undefined}
            />}

            {chooseDate && !phoneStep && <section aria-label="Select dates to edit" className="flex flex-col items-start gap-2">
              <h3 className="text-base font-semibold">Which dates would you like to change?</h3>
              {draft.periods.map((p) => <Button key={p.id} variant="secondary" onPress={() => onEdit({ kind: "dates", periodId: p.id })}>{describePeriod(p, ctx.timezone)}</Button>)}
            </section>}
            {phoneStep && (
              <>
                <div ref={phoneGuide} tabIndex={-1} className="outline-none">
                  {showGuide && phoneIssue && (
                    <motion.div initial={reduceMotion ? false : { opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
                      <Alert tone="warning" title="One thing to check before continuing" actions={
                        phoneIssue.path === "scope" ? <Button size="sm" onPress={() => document.getElementById(scopeLabelId)?.focus()}>Choose phones</Button> :
                        phoneIssue.step === 3 ? <Button size="sm" onPress={() => onEdit({ kind: "greeting" })}>Set up greeting</Button> :
                        phoneIssue.path.startsWith("periods.") ? <Button size="sm" onPress={() => {
                          const index = Number(phoneIssue.path.split(".")[1]);
                          document.getElementById(scopeLabelId + "-period-" + index)?.focus();
                        }}>Go to period</Button> :
                        <Button size="sm" onPress={() => onEdit({ kind: "calls" })}>Choose call handling</Button>
                      }>
                        {phoneIssue.message}
                      </Alert>
                    </motion.div>
                  )}
                </div>
                {(draft.periods.length === 0 || draft.periods.some((p) => !p.calls)) && (
                  <CallsEditor draft={draft} setDraft={setDraft} issueFor={(path) => showGuide ? issues.find((issue) => issue.path === path)?.message ?? null : null} />
                )}
                {draft.periods.length > 0 && (
                  <details className="rounded-sm border border-line p-4" open={draft.periods.some((p) => Boolean(p.calls)) || undefined}>
                    <summary className="cursor-pointer text-base font-medium">Different call handling for individual dates</summary>
                    <div className="mt-3 flex flex-col gap-item">
                    {draft.periods.map((p, index) => (
                      <div key={p.id} id={scopeLabelId + "-period-" + index} tabIndex={-1} className="flex flex-col gap-item rounded-md border border-line p-4 focus:shadow-focus">
                        <div>
                          {p.label && <p className="font-medium">{p.label}</p>}
                          <p className="text-sm text-fg-secondary">{describePeriod(p, ctx.timezone)}</p>
                        </div>
                        <Select
                          aria-label={"Call handling for " + (p.label || describePeriod(p, ctx.timezone))}
                          value={p.calls?.option ?? "default"}
                          options={[
                            { value: "default", label: draft.callOption ? "Default: " + CALL_OPTION_LABELS[draft.callOption] : "Use default" },
                            ...callOptions,
                          ]}
                          onChange={(v) => setPeriodCalls(p.id, v === "default" ? undefined : { option: v as CallOption, forwardNumber: v === "forward" ? p.calls?.forwardNumber ?? "" : "", instructions: v === "custom" ? p.calls?.instructions ?? "" : "" })}
                        />
                        {p.calls?.option === "forward" && (
                          <Input label="Forward calls to" inputMode="tel" maxLength={40} description="An Australian mobile or landline. We'll verify the number with you." value={p.calls.forwardNumber} onChange={(forwardNumber) => p.calls && setPeriodCalls(p.id, { ...p.calls, forwardNumber })} />
                        )}
                        {p.calls?.option === "custom" && (
                          <Textarea label="What should happen to calls?" maxLength={1500} value={p.calls.instructions} onChange={(instructions) => p.calls && setPeriodCalls(p.id, { ...p.calls, instructions })} />
                        )}
                      </div>
                    ))}
                    </div>
                  </details>
                )}
                {draftNeedsGreeting(draft) && (
                  <div className="flex flex-wrap items-center justify-between gap-item">
                    <div>
                      <h3 className="font-semibold">Caller greeting</h3>
                      <p className="text-sm text-fg-secondary">Shared by periods that use a greeting.</p>
                    </div>
                    <Button size="sm" variant="secondary" onPress={() => onEdit({ kind: "greeting" })}>Review greeting</Button>
                  </div>
                )}
              </>
            )}

            {phoneStep && multiSite && (
              <section className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-item gap-y-item">
                <span className="flex h-6 items-center text-fg-muted [&_svg]:size-4" aria-hidden>
                  <Layers />
                </span>
                <h3 id={scopeLabelId} tabIndex={-1} className="flex min-h-6 items-center text-base font-medium text-fg focus:shadow-focus">
                  Which phones does this apply to?
                </h3>
                <div className="col-start-2 flex min-w-0 flex-col gap-group">
                    <ChoiceCardGroup aria-labelledby={scopeLabelId} value={draft.scope.mode} onChange={(v) => setDraft((d) => ({ ...d, scope: { ...d.scope, mode: v as "all" | "selected" } }))}>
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
                  {scopeIssue && <p className="text-sm font-medium text-error-text">{scopeIssue}</p>}
                </div>
              </section>
            )}

            {!phoneStep && <>
            {changing && <Button variant="secondary" className="self-start" onPress={onAddDates}>Add more dates</Button>}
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
                <p className="text-sm text-fg-secondary">{ctx.confirmEmail ? `We'll send confirmation to ${ctx.confirmEmail}, the address you verified.` : "We'll confirm with you once it's set up."}</p>
              </div>
              {noteOpen && (
                <div id={noteId}>
                  <Textarea className="max-w-[70ch]" aria-label="Note for our team" autoFocus={!draft.notes} value={draft.notes} onChange={(v) => setDraft((d) => ({ ...d, notes: v }))} />
                </div>
              )}
            </section>

            <p className="max-w-[70ch] text-base text-fg-secondary">
              {changing ? "Sending this doesn't change your phones straight away. A TranTech technician will review your request, set it up and let you know once it's done." : "We'll note your answer and leave your phones as they are."}
            </p>

            {submitError && <Alert tone="error" title={submitError} />}
            </>}
          </motion.div>
        </div>
      )}
    </Modal>
  );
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
