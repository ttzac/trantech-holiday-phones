"use client";

import { History, Lightbulb, Mic, PhoneCall, PhoneForwarded, PhoneIncoming, PhoneOff, Settings2, Voicemail } from "lucide-react";
import type { ReactNode } from "react";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { checkForwardingNumber } from "@/lib/phone";
import { CALL_OPTION_LABELS, type CallOption, type Draft } from "@/lib/portal/schema";
import { Question } from "./question";

export { Question };
export type SetDraft = (u: (d: Draft) => Draft) => void;

export const CALL_DESCRIPTIONS: Partial<Record<CallOption, string>> = {
  greeting_voicemail: "Callers hear your message, then can leave a voicemail.",
  greeting_only: "Callers hear your message. No voicemail.",
  forward: "Calls go to a mobile or another office.",
  message_disconnect: "Callers hear your message, then the call ends.",
  existing: "Same as we set up for you last time.",
  custom: "Tell us what you need.",
  recommend: "We'll suggest what works best and confirm with you.",
};

export const CALL_ICONS: Record<CallOption, ReactNode> = {
  greeting_voicemail: <Voicemail aria-hidden />,
  greeting_only: <Mic aria-hidden />,
  forward: <PhoneForwarded aria-hidden />,
  message_disconnect: <PhoneOff aria-hidden />,
  existing: <History aria-hidden />,
  recommend: <Lightbulb aria-hidden />,
  custom: <Settings2 aria-hidden />,
};

const OPTIONS: CallOption[] = ["greeting_voicemail", "greeting_only", "forward", "message_disconnect", "existing", "recommend", "custom"];

/** The "Incoming calls" choices: call handling option, forward number, instructions, urgent contact. */
export function CallsEditor({ draft, setDraft, issueFor }: { draft: Draft; setDraft: SetDraft; issueFor: (p: string) => string | null }) {
  const forward = draft.forwardNumber.trim() ? checkForwardingNumber(draft.forwardNumber) : null;
  return (
    <div className="flex flex-col gap-section">
      <Question icon={<PhoneIncoming aria-hidden />} title="When someone calls while you're closed…" error={issueFor("callOption")}>
        {(labelledBy) => (
          <ChoiceCardGroup
            columns="lg-2"
            aria-labelledby={labelledBy}
            value={draft.callOption ?? null}
            isInvalid={Boolean(issueFor("callOption"))}
            onChange={(v) => {
              const o = v as CallOption;
              setDraft((d) => ({ ...d, callOption: o, greetingEdited: d.callOption === o ? d.greetingEdited : false, greetingMode: d.greetingMode === "custom" && d.callOption !== o ? "template" : d.greetingMode }));
            }}
          >
            {OPTIONS.map((o) => (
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
          className="max-w-[70ch]"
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
