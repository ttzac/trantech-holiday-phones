"use client";

import { LinkButton } from "@/components/ui/link-button";

export function HelpView({ support, businessName }: { support: { supportEmail: string; supportPhone: string; companyName: string }; businessName: string }) {
  return (
    <div className="max-w-xl space-y-8">
      <section aria-labelledby="help-contact">
        <h2 id="help-contact" className="text-lg font-medium">
          Contact {support.companyName}
        </h2>
        <p className="mt-1 text-base text-fg-secondary">Questions about {businessName}&apos;s phones or a request? We are happy to help.</p>
        <dl className="mt-4 space-y-2 text-base">
          {support.supportPhone && (
            <div className="flex gap-3">
              <dt className="w-14 text-fg-secondary">Phone</dt>
              <dd>
                <LinkButton href={`tel:${support.supportPhone.replace(/\s/g, "")}`}>{support.supportPhone}</LinkButton>
              </dd>
            </div>
          )}
          {support.supportEmail && (
            <div className="flex gap-3">
              <dt className="w-14 text-fg-secondary">Email</dt>
              <dd>
                <LinkButton href={`mailto:${support.supportEmail}`}>{support.supportEmail}</LinkButton>
              </dd>
            </div>
          )}
        </dl>
      </section>
      <section aria-labelledby="help-how">
        <h2 id="help-how" className="text-lg font-medium">
          How it works
        </h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-base text-fg-secondary">
          <li>The calendar shows your arrangements and public holidays.</li>
          <li>Requests lists what you have sent to TranTech and where each one is up to.</li>
          <li>Setting up or changing arrangements is temporarily unavailable. Contact us above if you need a change now.</li>
        </ul>
      </section>
    </div>
  );
}


