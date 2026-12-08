import type { ReactNode } from "react";
import { TranTechLogo } from "@/components/brand/logo";
import { LinkButton } from "@/components/ui/link-button";
import { cx } from "@/utils/cx";

export function PortalShell({
  children,
  businessName,
  support,
  width = "narrow",
}: {
  children: ReactNode;
  businessName?: string;
  support?: { supportEmail: string; supportPhone: string; companyName: string };
  /** "narrow" is a single reading column; "wide" gives the request form room for two-column layouts on large screens. */
  width?: "narrow" | "wide";
}) {
  const maxW = width === "wide" ? "max-w-6xl" : "max-w-[680px]";
  return (
    <div className="flex min-h-dvh flex-col bg-app">
      <header className="border-b border-line bg-surface">
        <div className={cx("mx-auto flex h-topbar items-center justify-between gap-4 px-4 sm:px-6", maxW)}>
          <TranTechLogo className="h-9 w-auto" />
          {businessName && <p className="truncate text-base font-medium text-fg-secondary">{businessName}</p>}
        </div>
      </header>
      <main className={cx("mx-auto w-full flex-1 px-4 pb-16 pt-8 sm:px-6 sm:pt-10", maxW)}>{children}</main>
      {support && (
        <footer className="border-t border-line bg-surface">
          <div className={cx("mx-auto flex flex-wrap items-center gap-x-1.5 gap-y-1 px-4 py-6 text-base text-fg-secondary sm:px-6", maxW)}>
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
