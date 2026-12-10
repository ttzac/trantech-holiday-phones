"use client";

import { PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { HELP_TOPICS, type StepId } from "@/components/portal/onboarding/steps";

export function HelpView({ support, businessName, onShowTopic, onReplayTour }: { support: { supportEmail: string; supportPhone: string; companyName: string }; businessName: string; onShowTopic: (step: StepId) => void; onReplayTour: () => void }) {
  return (
    <div className="max-w-xl space-y-8 p-6">
      <section aria-labelledby="help-contact">
        <h2 id="help-contact" className="text-lg font-medium">
          Contact {support.companyName}
        </h2>
        <p className="mt-1 text-base text-fg-secondary">Questions about {businessName}&apos;s phones or a request? We are happy to help.</p>
        <dl className="mt-4 space-y-2 text-base">
          {support.supportPhone && (
            <div className="flex gap-3">
              <dt className="w-14 text-fg-muted">Phone</dt>
              <dd>
                <LinkButton href={`tel:${support.supportPhone.replace(/\s/g, "")}`}>{support.supportPhone}</LinkButton>
              </dd>
            </div>
          )}
          {support.supportEmail && (
            <div className="flex gap-3">
              <dt className="w-14 text-fg-muted">Email</dt>
              <dd>
                <LinkButton href={`mailto:${support.supportEmail}`}>{support.supportEmail}</LinkButton>
              </dd>
            </div>
          )}
        </dl>
      </section>
      <section aria-labelledby="help-guide">
        <h2 id="help-guide" className="text-lg font-medium">
          Show me how
        </h2>
        <p className="mt-1 text-base text-fg-secondary">Pick a question and we&apos;ll point to it on your calendar. Nothing you do here changes your arrangements.</p>
        <ul className="mt-3 flex flex-col">
          {HELP_TOPICS.map((t) => (
            <li key={t.step} className="border-b border-line-subtle last:border-0">
              <button type="button" onClick={() => onShowTopic(t.step)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-sm text-left text-base text-fg outline-none hover:text-accent-text focus-visible:shadow-focus">
                <span>{t.label}</span>
                <span className="text-sm text-fg-muted">Show me</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <Button variant="secondary" leadingIcon={<PlayCircle aria-hidden />} onPress={onReplayTour}>
            Replay the quick tour
          </Button>
        </div>
      </section>
      <section aria-labelledby="help-how">
        <h2 id="help-how" className="text-lg font-medium">
          How it works
        </h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-base text-fg-secondary">
          <li>Click or drag dates on the calendar to add an arrangement.</li>
          <li>We review your requests and set up your phones.</li>
          <li>You can change a request any time.</li>
        </ul>
      </section>
    </div>
  );
}
