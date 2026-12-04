"use client";

import { Activity, Building2, CalendarDays, Inbox, LayoutGrid, LogOut, Megaphone, MessageSquareText, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import Link from "next/link";
import { TranTechLogo } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/avatar";
import { cx } from "@/utils/cx";

export const NAV_ITEMS = [
  { href: "/app", label: "Overview", icon: LayoutGrid, exact: true },
  { href: "/app/requests", label: "Requests", icon: Inbox },
  { href: "/app/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/app/clients", label: "Clients", icon: Building2 },
  { href: "/app/holidays", label: "Holiday calendar", icon: CalendarDays },
  { href: "/app/templates", label: "Greeting templates", icon: MessageSquareText },
  { href: "/app/activity", label: "Activity", icon: Activity },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

export function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
}

const focus = "outline-none focus-visible:ring-2 focus-visible:ring-cyan";

export function NavList({ pathname, reviewCount, collapsed }: { pathname: string; reviewCount: number; collapsed: boolean }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
        const active = isActive(pathname, href, exact);
        const count = href === "/app/requests" && reviewCount > 0 ? reviewCount : undefined;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            aria-label={collapsed ? (count ? `${label}, ${count} awaiting review` : label) : undefined}
            title={collapsed ? label : undefined}
            className={cx(
              "relative flex h-10 items-center gap-3 rounded-md text-base transition-colors duration-150 motion-safe:active:scale-[0.98] [&_svg]:size-4 [&_svg]:shrink-0",
              focus,
              collapsed ? "justify-center px-0" : "px-3",
              active ? "bg-sidebar-hover font-medium text-fg-inverse" : "text-sidebar-fg-muted hover:bg-sidebar-raised hover:text-fg-inverse",
            )}
          >
            {active && <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-cyan" />}
            <Icon aria-hidden className={active ? "text-cyan" : undefined} />
            {!collapsed && (
              <>
                <span className="flex-1 truncate">{label}</span>
                {count !== undefined && <span className="tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-sm font-medium text-fg-inverse">{count}</span>}
              </>
            )}
            {collapsed && count !== undefined && <span aria-hidden className="absolute right-2 top-2 size-2 rounded-full bg-accent ring-2 ring-sidebar" />}
          </Link>
        );
      })}
    </nav>
  );
}

export function SidebarProfile({ name, role, signOutAction, collapsed }: { name: string; role: string; signOutAction: () => Promise<void>; collapsed: boolean }) {
  return (
    <div className={cx("flex shrink-0 items-center gap-3 border-t border-sidebar-line py-4", collapsed ? "flex-col px-2" : "px-4")}>
      <Avatar name={name} size="md" />
      {!collapsed && (
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-medium text-fg-inverse">{name}</div>
          <div className="truncate text-sm text-sidebar-fg-muted">{role}</div>
        </div>
      )}
      <form action={signOutAction}>
        <button
          type="submit"
          aria-label="Sign out"
          title="Sign out"
          className={cx("inline-flex size-8 items-center justify-center rounded-sm text-sidebar-fg-muted transition-colors duration-150 hover:bg-sidebar-raised hover:text-fg-inverse", focus)}
        >
          <LogOut aria-hidden className="size-4" />
        </button>
      </form>
    </div>
  );
}

/** Dark navy navigation. Expanded (labels) or collapsed (icons); the same body is used in the mobile drawer. */
export function NavigationSidebar({
  pathname,
  reviewCount,
  collapsed,
  onToggle,
  name,
  role,
  signOutAction,
  localMode,
}: {
  pathname: string;
  reviewCount: number;
  collapsed: boolean;
  onToggle: () => void;
  name: string;
  role: string;
  signOutAction: () => Promise<void>;
  localMode: boolean;
}) {
  return (
    <aside
      aria-label="Navigation"
      className={cx(
        "sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden bg-sidebar text-sidebar-fg transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex",
        collapsed ? "w-[72px]" : "w-64",
      )}
    >
      <div className={cx("flex h-topbar shrink-0 items-center border-b border-sidebar-line", collapsed ? "justify-center px-2" : "justify-between pl-4 pr-3")}>
        {!collapsed && (
          <Link href="/app" aria-label="Phone Planner overview" className={cx("rounded-sm p-1", focus)}>
            <TranTechLogo tone="dark" className="h-8 w-auto" />
          </Link>
        )}
        <button
          type="button"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          onClick={onToggle}
          className={cx("inline-flex size-8 items-center justify-center rounded-sm text-sidebar-fg-muted transition-colors duration-150 hover:bg-sidebar-raised hover:text-fg-inverse", focus)}
        >
          {collapsed ? <PanelLeftOpen aria-hidden className="size-4" /> : <PanelLeftClose aria-hidden className="size-4" />}
        </button>
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3">
        <NavList pathname={pathname} reviewCount={reviewCount} collapsed={collapsed} />
      </div>
      {localMode && !collapsed && <p className="mx-4 mb-3 rounded-sm bg-warning-soft px-2 py-1.5 text-sm font-medium text-warning-text">Local developer sign-in</p>}
      <SidebarProfile name={name} role={role} signOutAction={signOutAction} collapsed={collapsed} />
    </aside>
  );
}
