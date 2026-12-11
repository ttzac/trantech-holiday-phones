"use client";

import { Building2, CalendarDays, ClipboardList, LifeBuoy, type LucideIcon } from "lucide-react";
import { TranTechLogo } from "@/components/brand/logo";
import { navItemClass } from "@/components/ui/nav-item";
import { Tab, TabList, TabPanel, Tabs } from "@/components/ui/tabs";
import { cx } from "@/utils/cx";
import type { AppShellProps, PortalView } from "./contracts";

type Destination = { view: Exclude<PortalView, "history" | "plan">; label: string; shortLabel?: string; icon: LucideIcon };

const destinations: Destination[] = [
  { view: "calendar", label: "Calendar", icon: CalendarDays },
  { view: "requests", label: "Requests", icon: ClipboardList },
  { view: "help", label: "Help and support", shortLabel: "Help", icon: LifeBuoy },
];

export function AppShell({ businessName, view, onViewChange, title, subtitle, actions, children }: AppShellProps) {
  const current = view === "history" ? "requests" : view === "plan" ? "calendar" : view;

  return (
    <div className="flex min-h-dvh flex-col bg-surface text-fg lg:flex-row print:block">
      <a href="#portal-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-sm focus:bg-surface focus:p-3 focus:shadow-focus print:hidden">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh w-[216px] shrink-0 flex-col border-r border-line-subtle bg-subtle px-3 pb-4 pt-8 lg:flex print:hidden">
        <div className="px-3">
          <TranTechLogo className="h-10 w-auto" />
          <p className="mt-3 text-base font-medium text-fg-secondary">Phone arrangements</p>
        </div>
        <nav aria-label="Portal" className="mt-8 flex flex-1 flex-col gap-1">
          {destinations.map(({ view: target, label, icon: Icon }) => {
            const active = current === target;
            return (
              <button
                type="button"
                key={target}
                aria-current={active ? "page" : undefined}
                onClick={() => onViewChange(target)}
                className={navItemClass({ className: cx(
                  "h-11 rounded-sm text-left motion-reduce:transition-none",
                  target === "help" && "mt-auto",
                  active && "bg-accent-soft font-medium text-accent-text hover:bg-accent-soft [&_svg]:text-accent-text hover:[&_svg]:text-accent-text",
                ) })}
              >
                <Icon aria-hidden />
                {label}
              </button>
            );
          })}
        </nav>
        <div className="mt-3 flex items-center gap-3 border-t border-line-subtle px-3 pt-4 text-base text-fg-secondary">
          <Building2 aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 break-words">{businessName}</span>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-line-subtle px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-6 lg:hidden print:hidden">
          <TranTechLogo className="h-8 w-auto shrink-0" />
          <span className="min-w-0 break-words text-right text-base text-fg-secondary">{businessName}</span>
        </div>
        <main id="portal-main" tabIndex={-1} className="mx-auto w-full max-w-[1800px] flex-1 px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] pt-6 outline-none sm:px-6 lg:px-8 lg:pb-8 lg:pt-8 print:p-0">
          <header className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold sm:text-3xl">{title}</h1>
              {subtitle && <p className="mt-1 text-base text-fg-secondary">{subtitle}</p>}
            </div>
            {actions}
          </header>
          {current === "requests" ? (
            <Tabs selectedKey={view} onSelectionChange={(key) => onViewChange(key === "history" ? "history" : "requests")}>
              <TabList aria-label="Requests">
                <Tab id="requests" className="h-11 px-1">Active</Tab>
                <Tab id="history" className="h-11 px-1">History</Tab>
              </TabList>
              <TabPanel id="requests">{view === "requests" && children}</TabPanel>
              <TabPanel id="history">{view === "history" && children}</TabPanel>
            </Tabs>
          ) : children}
        </main>
      </div>

      <nav aria-label="Portal" className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
        {destinations.map(({ view: target, label, shortLabel, icon: Icon }) => {
          const active = current === target;
          return (
            <button type="button" key={target} aria-label={label} aria-current={active ? "page" : undefined} onClick={() => onViewChange(target)}
              className={cx("flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-base outline-none transition-colors duration-150 focus-visible:shadow-focus motion-reduce:transition-none",
                active ? "font-medium text-accent-text" : "text-fg-secondary hover:text-fg")}>
              <Icon aria-hidden className="size-4" />{shortLabel ?? label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
