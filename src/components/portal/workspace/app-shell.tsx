"use client";

import { CalendarDays, ClipboardList, History, LifeBuoy, type LucideIcon } from "lucide-react";
import { TranTechLogo } from "@/components/brand/logo";
import { navItemClass } from "@/components/ui/nav-item";
import { cx } from "@/utils/cx";
import type { AppShellProps, PortalView } from "./contracts";

type NavDef = { view: PortalView; label: string; icon: LucideIcon };

const MAIN_NAV: NavDef[] = [
  { view: "calendar", label: "Calendar", icon: CalendarDays },
  { view: "requests", label: "My requests", icon: ClipboardList },
  { view: "history", label: "Request history", icon: History },
];
const HELP_NAV: NavDef = { view: "help", label: "Help and support", icon: LifeBuoy };

const MOBILE_NAV: NavDef[] = [
  { view: "calendar", label: "Calendar", icon: CalendarDays },
  { view: "requests", label: "Requests", icon: ClipboardList },
  { view: "history", label: "History", icon: History },
  { view: "help", label: "Help", icon: LifeBuoy },
];

export function AppShell({ businessName, view, onViewChange, title, subtitle, actions, panel, children }: AppShellProps) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-app text-fg print:block print:h-auto print:overflow-visible">
      <a
        href="#portal-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-base focus:shadow-focus print:hidden"
      >
        Skip to content
      </a>

      {/* Mobile header */}
      <header className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] lg:hidden print:hidden">
        <TranTechLogo className="h-8 w-auto shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-fg-muted">{businessName}</p>
          <h1 className="truncate text-base font-medium">{title}</h1>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>

      <div className="flex min-h-0 flex-1 print:block">
        {/* Desktop sidebar */}
        <aside className="hidden w-[200px] shrink-0 flex-col border-r border-line bg-app lg:flex print:hidden">
          <div className="px-4 pb-4 pt-5">
            <TranTechLogo className="h-9 w-auto" />
            <p className="mt-3 break-words text-base font-medium leading-snug">{businessName}</p>
          </div>
          <nav aria-label="Portal" className="flex flex-1 flex-col gap-0.5 px-2">
            {MAIN_NAV.map((n) => (
              <NavButton key={n.view} item={n} active={view === n.view} onClick={() => onViewChange(n.view)} />
            ))}
          </nav>
          <div className="px-2 pb-3 pt-2">
            <NavButton item={HELP_NAV} active={view === "help"} onClick={() => onViewChange("help")} />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col print:block">
          {/* Desktop header */}
          <header className="hidden h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface px-6 lg:flex print:hidden">
            <div className="flex min-w-0 items-baseline gap-3">
              <h1 className="truncate text-lg font-medium">{title}</h1>
              {subtitle && <p className="truncate text-base text-fg-muted">{subtitle}</p>}
            </div>
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
          </header>

          <div className="flex min-h-0 flex-1 print:block">
            <main id="portal-main" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto outline-none print:h-auto print:overflow-visible">
              {children}
            </main>
            {panel && (
              <aside aria-label="Details" className="hidden w-[300px] shrink-0 overflow-y-auto border-l border-line bg-surface lg:block print:hidden">
                {panel}
              </aside>
            )}
          </div>
        </div>
      </div>

      {/* Mobile bottom tab bar */}
      <nav aria-label="Portal" className="shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
        <ul className="grid grid-cols-4">
          {MOBILE_NAV.map((n) => {
            const active = view === n.view;
            const Icon = n.icon;
            return (
              <li key={n.view}>
                <button
                  type="button"
                  onClick={() => onViewChange(n.view)}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-sm outline-none transition-colors duration-150 focus-visible:shadow-focus motion-reduce:transition-none",
                    active ? "font-medium text-fg" : "text-fg-secondary hover:text-fg",
                  )}
                >
                  <Icon aria-hidden className="size-5" />
                  <span className="max-w-full truncate">{n.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function NavButton({ item, active, onClick }: { item: NavDef; active: boolean; onClick: () => void }) {
  const Icon = item.icon;
  return (
    <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} className={cx(navItemClass({ active }), "w-full text-left motion-reduce:transition-none")}>
      <Icon aria-hidden />
      <span className="flex-1 truncate">{item.label}</span>
    </button>
  );
}
