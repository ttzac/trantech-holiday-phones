import type { ReactNode } from "react";
import { Mail, Phone, UserRound } from "lucide-react";
import { GreetingPlayer } from "@/app/portal/greeting-audio";
import { CopyButton } from "@/components/ui/copy-button";
import { Panel } from "@/components/ui/panel";
import { checkForwardingNumber } from "@/lib/phone";
import { formatDuration } from "@/lib/portal/audio";
import { CALL_OPTION_LABELS, needsGreeting, type Draft } from "@/lib/portal/schema";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[148px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-base text-fg">{children}</dd>
    </div>
  );
}

/**
 * How callers will be handled. Only the fields that matter for the arrangement the client chose:
 * a forwarding number only for forwarding, greeting wording only where a greeting is played.
 * Hidden entirely for "open as normal" (nothing to configure).
 */
export function CallHandlingSummary({ draft, greetingText, scopeLabel, audioSrc }: { draft: Draft; greetingText: string | null; scopeLabel: string; audioSrc?: string }) {
  if (draft.operation === "normal" || draft.operation === null) return null;
  const option = draft.callOption;
  const forward = option === "forward" ? checkForwardingNumber(draft.forwardNumber) : null;
  const greeting = option && needsGreeting(option);
  const audio = draft.greetingMode === "audio" ? draft.greetingAudio : null;

  return (
    <Panel title="Call handling">
      <dl className="divide-y divide-line-subtle">
        <Row label="Arrangement">{option ? CALL_OPTION_LABELS[option] : "Not specified"}</Row>
        <Row label="Applies to">{scopeLabel}</Row>
        {forward && (
          <Row label="Forward calls to">
            <div className="flex flex-wrap items-center gap-2">
              <span className="tabular font-medium">{forward.ok ? forward.display : draft.forwardNumber}</span>
              {forward.ok && <span className="text-sm text-fg-muted">{forward.kind}</span>}
              {forward.ok && <CopyButton size="2xs" text={forward.e164} label="Copy number" />}
            </div>
          </Row>
        )}
        {draft.callInstructions.trim() && <Row label="Instructions">{<span className="whitespace-pre-line">{draft.callInstructions.trim()}</span>}</Row>}
        {greeting && (
          <Row label="Greeting">
            {draft.greetingMode === "assist" ? (
              <span className="text-fg-secondary">The client asked TranTech to write it.</span>
            ) : audio ? (
              <div className="flex flex-col gap-2">
                <span className="text-fg-secondary">
                  {audio.source === "recorded" ? "Recorded greeting" : "Uploaded audio greeting"}
                  {audio.durationMs !== null ? ` · ${formatDuration(audio.durationMs)}` : ""}
                </span>
                {audioSrc && <GreetingPlayer src={audioSrc} durationMs={audio.durationMs} label="Audio greeting" />}
              </div>
            ) : greetingText ? (
              <div className="flex flex-col items-start gap-2">
                <p className="whitespace-pre-line rounded-sm bg-subtle px-3 py-2">{greetingText}</p>
                <CopyButton size="2xs" text={greetingText} label="Copy greeting" />
              </div>
            ) : (
              <span className="text-fg-muted">No greeting provided.</span>
            )}
          </Row>
        )}
        {draft.emergencyContact.trim() && <Row label="Emergency contact">{draft.emergencyContact.trim()}</Row>}
        {draft.notes.trim() && <Row label="Client notes"><span className="whitespace-pre-line">{draft.notes.trim()}</span></Row>}
      </dl>
    </Panel>
  );
}

/** Who submitted it, on one line, with copy actions. */
export function ContactSummary({ name, email, phone, onFile }: { name: string; email: string; phone: string; onFile?: boolean }) {
  if (!name && !email && !phone) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-line bg-surface px-4 py-3 text-base">
      <span className="inline-flex items-center gap-2 font-medium text-fg">
        <UserRound aria-hidden className="size-4 text-fg-muted" />
        {name || "Contact"}
      </span>
      {email && (
        <span className="inline-flex items-center gap-2 text-fg-secondary">
          <Mail aria-hidden className="size-4 text-fg-muted" />
          <a href={`mailto:${email}`} className="rounded-xs outline-none hover:text-fg hover:underline focus-visible:shadow-focus">
            {email}
          </a>
          <CopyButton size="2xs" text={email} label="Copy email" />
        </span>
      )}
      {onFile !== undefined && (
        <span className={onFile ? "text-sm font-medium text-success-text" : "text-sm font-medium text-warning-text"}>
          {onFile ? "Matches a contact on file" : "Not a contact on file: verify before acting"}
        </span>
      )}
      {phone && (
        <span className="inline-flex items-center gap-2 text-fg-secondary">
          <Phone aria-hidden className="size-4 text-fg-muted" />
          <a href={`tel:${phone.replace(/\s/g, "")}`} className="tabular rounded-xs outline-none hover:text-fg hover:underline focus-visible:shadow-focus">
            {phone}
          </a>
          <CopyButton size="2xs" text={phone} label="Copy phone" />
        </span>
      )}
    </div>
  );
}
