"use client";

import { History, Lightbulb, Mic, PhoneCall, PhoneForwarded, PhoneIncoming, PhoneOff, Settings2, Voicemail } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Radio, RadioGroup } from "react-aria-components";
import { ChevronDown, Plus } from "lucide-react";
import { ChoiceCard, ChoiceCardGroup } from "@/components/ui/choice-card";
import { cx } from "@/utils/cx";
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

/** Compact mode: the three common choices first, the rest one tap away. */
const COMMON: CallOption[] = ["greeting_voicemail", "forward", "greeting_only"];
const MORE: CallOption[] = OPTIONS.filter((o) => !COMMON.includes(o));
const SHORT_DESCRIPTIONS: Partial<Record<CallOption, string>> = {
  greeting_voicemail: "Most popular",
  forward: "To a mobile or another office",
  greeting_only: "No voicemail",
  message_disconnect: "Then the call ends",
  existing: "Same as last time",
  recommend: "We'll suggest one and confirm",
  custom: "Tell us what you need",
};

function CompactOption({ option }: { option: CallOption }) {
  return (
    <Radio
      value={option}
      className={cx(
        "group flex cursor-default items-center gap-3 rounded-md bg-surface px-4 py-3 outline-none ring-1 ring-inset ring-line transition-[box-shadow,background] motion-reduce:transition-none",
        "data-hovered:bg-subtle data-selected:bg-accent-soft data-selected:shadow-[inset_0_0_0_1.5px_var(--color-accent)] data-focus-visible:shadow-[inset_0_0_0_1.5px_var(--color-accent),var(--shadow-focus)]",
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-subtle text-fg-secondary group-data-selected:bg-surface group-data-selected:text-accent [&_svg]:size-[18px]">{CALL_ICONS[option]}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium text-fg">{CALL_OPTION_LABELS[option]}</span>
        <span className="block text-sm text-fg-muted">{SHORT_DESCRIPTIONS[option]}</span>
      </span>
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface group-data-selected:border-accent group-data-selected:bg-accent">
        <span className="size-2 scale-0 rounded-full bg-white transition-transform group-data-selected:scale-100" />
      </span>
    </Radio>
  );
}

function CompactCalls({ draft, setDraft, issueFor }: { draft: Draft; setDraft: SetDraft; issueFor: (p: string) => string | null }) {
  const forward = draft.forwardNumber.trim() ? checkForwardingNumber(draft.forwardNumber) : null;
  const moreSelected = Boolean(draft.callOption && MORE.includes(draft.callOption));
  const [moreOpen, setMoreOpen] = useState(false);
  const [urgentOpen, setUrgentOpen] = useState(() => draft.emergencyContact.trim().length > 0);
  const showMore = moreOpen || moreSelected;
  const choose = (v: string) => {
    const o = v as CallOption;
    setDraft((d) => ({ ...d, callOption: o, greetingEdited: d.callOption === o ? d.greetingEdited : false, greetingMode: d.greetingMode === "custom" && d.callOption !== o ? "template" : d.greetingMode }));
  };
  const callError = issueFor("callOption");
  return (
    <div className="flex flex-col gap-group">
      <RadioGroup aria-label="What happens to calls while you're closed" value={draft.callOption ?? null} onChange={choose} isInvalid={Boolean(callError)} className="flex flex-col gap-item">
        <p className="text-sm text-fg-secondary">Choose one. You can change it later.</p>
        <div className="flex flex-col gap-2">
          {COMMON.map((o) => (
            <CompactOption key={o} option={o} />
          ))}
          {showMore && MORE.map((o) => <CompactOption key={o} option={o} />)}
        </div>
        {!showMore && (
          <button type="button" onClick={() => setMoreOpen(true)} className="inline-flex cursor-pointer items-center gap-1 self-start rounded-xs text-sm font-medium text-accent-text outline-none hover:underline focus-visible:shadow-focus">
            <ChevronDown className="size-4" aria-hidden /> Show 4 more options
          </button>
        )}
        {callError && <p className="text-sm font-medium text-error-text">{callError}</p>}
      </RadioGroup>

      {draft.callOption === "forward" && (
        <div className="flex flex-col gap-related">
          <Input
            icon={<PhoneForwarded aria-hidden />}
            label="Forward calls to"
            className="max-w-sm"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0412 345 678"
            value={draft.forwardNumber}
            onChange={(v) => setDraft((d) => ({ ...d, forwardNumber: v }))}
            isInvalid={Boolean(issueFor("forwardNumber")) || (forward !== null && !forward.ok)}
            errorMessage={issueFor("forwardNumber") ?? (forward && !forward.ok ? forward.error : undefined)}
            description={forward?.ok ? `${forward.kind}: ${forward.display}` : undefined}
          />
          {forward?.ok && forward.risk === "review" && <p className="text-sm font-medium text-warning-text">{forward.reason}. We&apos;ll check this with you first.</p>}
          <p className="text-sm text-fg-muted">We&apos;ll confirm this number with you before switching it on.</p>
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

      {draft.callOption && draft.callOption !== "forward" &&
        (urgentOpen ? (
          <Input
            icon={<PhoneCall aria-hidden />}
            label="Urgent contact number (optional)"
            description="The greeting can give callers this number."
            className="max-w-sm"
            inputMode="tel"
            autoFocus={!draft.emergencyContact}
            value={draft.emergencyContact}
            onChange={(v) => setDraft((d) => ({ ...d, emergencyContact: v }))}
          />
        ) : (
          <button type="button" onClick={() => setUrgentOpen(true)} className="inline-flex cursor-pointer items-center gap-1 self-start rounded-xs text-sm font-medium text-accent-text outline-none hover:underline focus-visible:shadow-focus">
            <Plus className="size-4" aria-hidden /> Add an urgent contact number
          </button>
        ))}
    </div>
  );
}

/** The "Incoming calls" choices: call handling option, forward number, instructions, urgent contact. */
export function CallsEditor({ draft, setDraft, issueFor, compact }: { draft: Draft; setDraft: SetDraft; issueFor: (p: string) => string | null; compact?: boolean }) {
  if (compact) return <CompactCalls draft={draft} setDraft={setDraft} issueFor={issueFor} />;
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
