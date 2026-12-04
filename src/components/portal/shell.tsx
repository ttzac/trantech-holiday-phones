import type { ReactNode } from "react";
import { TranTechLogo } from "@/components/brand/logo";
import { LinkButton } from "@/components/ui/link-button";

export function PortalShell({ children, businessName, support }: { children: ReactNode; businessName?: string; support?: { supportEmail: string; supportPhone: string; companyName: string } }) {
  return (
    <div className="flex min-h-dvh flex-col bg-app">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-topbar max-w-[680px] items-center justify-between gap-4 px-4 sm:px-6">
          <TranTechLogo className="h-9 w-auto" />
          {businessName && <p className="truncate text-base font-medium text-fg-secondary">{businessName}</p>}
        </div>
      </header>
      <main className="mx-auto w-full max-w-[680px] flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">{children}</main>
      {support && (
        <footer className="border-t border-line bg-surface">
          <div className="mx-auto flex max-w-[680px] flex-wrap items-center gap-x-1.5 gap-y-1 px-4 py-6 text-base text-fg-secondary sm:px-6">
            <span>Questions? Contact {support.companyName} on</span>
            {support.supportPhone && (
              <>
                <LinkButton href={`tel:${support.supportPhone.replace(/\s/g, "")}`}>{support.supportPhone}</LinkButton>
                <span>or</span>
              </>
            )}
            <LinkButton href={`mailto:${support.supportEmail}`}>{support.supportEmail}</LinkButton>
            <span>.</span>
          </div>
        </footer>
      )}
    </div>
  );
}
