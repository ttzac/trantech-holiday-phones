import type { ReactNode } from "react";
import { TranTechLogo } from "@/components/brand/logo";

export function PortalShell({ children, businessName, support }: { children: ReactNode; businessName?: string; support?: { supportEmail: string; supportPhone: string; companyName: string } }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-[680px] items-center justify-between gap-4 px-4 sm:px-6">
          <TranTechLogo className="h-9 w-auto" />
          {businessName && <p className="truncate text-[13px] font-medium text-muted">{businessName}</p>}
        </div>
      </header>
      <main className="mx-auto w-full max-w-[680px] flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10">{children}</main>
      {support && (
        <footer className="border-t border-line">
          <div className="mx-auto max-w-[680px] px-4 py-6 text-[13px] text-muted sm:px-6">
            Questions? Contact {support.companyName} on{" "}
            {support.supportPhone && (
              <>
                <a className="link" href={`tel:${support.supportPhone.replace(/\s/g, "")}`}>
                  {support.supportPhone}
                </a>{" "}
                or{" "}
              </>
            )}
            <a className="link" href={`mailto:${support.supportEmail}`}>
              {support.supportEmail}
            </a>
            .
          </div>
        </footer>
      )}
    </div>
  );
}
