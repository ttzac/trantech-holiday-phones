"use client";

import { ChevronDown, CircleAlert, Layers, ListChecks, LoaderCircle } from "lucide-react";
import { useId, useMemo, useState, type MutableRefObject } from "react";
import { RequestSummary } from "@/components/portal/summary";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { validateForSubmit, type Draft, type ValidationIssue } from "@/lib/portal/schema";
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
  idemRef,
  validationCtx,
  onClose,
  onEdit,
  onSubmitted,
}: {
  sync: PortalDraftSync;
  ctx: FlowCtx;
  reference: string;
  hasSubmitted: boolean;
  /** Held by the parent so a retry after a dropped connection reuses the same key. */
  idemRef: MutableRefObject<string>;
  validationCtx: Parameters<typeof validateForSubmit>[1];
  onClose: () => void;
  onEdit: (target: ReviewTarget) => void;
  onSubmitted: (info: { revisionNumber: number; submittedAt: string; draft: Draft }) => void;
}) {
  const { draft, setDraft, draftRef, versionRef, conflict, cancelPendingSave, loadLatest, keepMine } = sync;
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<ValidationIssue[]>([]);
  const [noteOpen, setNoteOpen] = useState(() => draft.notes.trim().length > 0);
  const noteId = useId();
  const scopeLabelId = useId();

  const changing = draft.operation !== null && draft.operation !== "normal";
  const live = useMemo(() => validateForSubmit(draft, validationCtx).issues, [draft, validationCtx]);
  const issues = live;
  const multiSite = ctx.locations.length + ctx.phoneSystems.length > 1;
  const scopeIssue = issues.find((i) => i.path === "scope")?.message ?? null;

  async function submit() {
    if (submitting) return;
    if (issues.length) return;
    cancelPendingSave();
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
        idemRef.current = newId();
        onSubmitted({ revisionNumber: body.revisionNumber, submittedAt: body.submittedAt, draft: draftRef.current });
        return;
      }
      if (res.status === 422 && Array.isArray(body.issues)) {
        setServerIssues(body.issues);
        setSubmitError("Some answers still need attention. Fix them and press Send again. Nothing was lost.");
      } else if (body.reason === "unchanged") {
        setSubmitError("Nothing has changed since your last submission.");
      } else if (res.status === 401) {
        setSubmitError("Your session has ended. Open the link from your email again. Your answers are saved.");
      } else {
        setSubmitError("We couldn't send your request. Nothing was lost. Check your connection and press Send again.");
      }
    } catch {
      setSubmitError("We couldn't reach TranTech. Nothing was lost. Check your connection and press Send again.");
    } finally {
      setSubmitting(false);
    }
  }

  const sendLabel = submitting ? "Sending…" : hasSubmitted ? "Send changes to TranTech" : draft.operation === "normal" ? "Confirm: no changes needed" : "Send to TranTech";
  const shownIssues = issues.length ? issues : serverIssues;

  return (
    <Modal
      isOpen
      onOpenChange={(o) => !o && !submitting && onClose()}
      size="lg"
      title="Review and send"
      description={hasSubmitted ? `You're changing request ${reference}. Nothing changes until you send it again.` : undefined}
      footer={() => (
        <>
          <Button variant="ghost" isDisabled={submitting} onPress={onClose}>
            Back to calendar
          </Button>
          <Button variant="primary" isDisabled={submitting || Boolean(conflict) || issues.length > 0} onPress={submit} leadingIcon={submitting ? <LoaderCircle className="animate-spin" aria-hidden /> : undefined}>
            {sendLabel}
          </Button>
        </>
      )}
    >
      <div className="flex flex-col gap-section">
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
            Press “Confirm: no changes needed” to let us know. Your phones stay exactly as they are. If something does need to change, go back and add your dates.
          </Alert>
        )}

        {shownIssues.length > 0 && (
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

        <RequestSummary
          draft={{ ...draft, contactName: "", contactEmail: "", contactPhone: "", notes: "" }}
          ctx={ctx}
          onEdit={(s) => onEdit(s === 1 ? { kind: "dates" } : s === 2 ? { kind: "calls" } : { kind: "greeting" })}
          audioSrc={draft.greetingAudio ? portalAudioUrl(draft.greetingAudio.id) : undefined}
        />

        {changing && multiSite && (
          <section className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-item gap-y-item">
            <span className="flex h-6 items-center text-fg-muted [&_svg]:size-4" aria-hidden>
              <Layers />
            </span>
            <h3 id={scopeLabelId} className="flex min-h-6 items-center text-base font-medium text-fg">
              Which phones does this apply to?
            </h3>
            <div className="col-start-2 flex min-w-0 flex-col gap-group">
              {(
              <>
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
              </>
              )}
              {scopeIssue && <p className="text-sm font-medium text-error-text">{scopeIssue}</p>}
            </div>
          </section>
        )}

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
      </div>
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
