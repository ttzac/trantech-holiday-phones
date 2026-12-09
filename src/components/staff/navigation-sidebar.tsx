"use client";

import { Activity, Building2, CalendarDays, CalendarRange, Clock, Inbox, LayoutGrid, LogOut, Megaphone, MessageSquareText, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { TranTechLogo } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/avatar";
import { cx } from "@/utils/cx";

export const NAV_ITEMS = [
  { href: "/app", label: "Overview", icon: LayoutGrid, exact: true, section: "management" },
  { href: "/app/requests", label: "Customer requests", icon: Inbox, section: "management" },
  { href: "/app/calendar", label: "Customer calendar", icon: CalendarRange, section: "management" },
  { href: "/app/clients", label: "Customers", icon: Building2, section: "management" },
  { href: "/app/campaigns", label: "Holiday campaigns", icon: Megaphone, section: "management" },
  { href: "/app/our-hours", label: "Our hours", icon: Clock, section: "business" },
  { href: "/app/holidays", label: "Public holidays", icon: CalendarDays, section: "more" },
  { href: "/app/templates", label: "Greeting templates", icon: MessageSquareText, section: "more" },
  { href: "/app/activity", label: "Activity", icon: Activity, section: "more" },
  { href: "/app/settings", label: "Settings", icon: Settings, section: "more" },
];

const SECTIONS: { id: string; label?: string }[] = [
  { id: "management", label: "Management" },
  { id: "business", label: "Our business" },
  { id: "more", label: "More" },
];

export function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
}

/** Focus on the dark sidebar: a light-accent ring (the 16% shadow-focus ring disappears on ink). */
const focus = "outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent";
/** Shared motion for chrome controls: colour only, short. */
const colorMotion = "transition-colors duration-150 ease-out";
/** Labels fade and drift as the sidebar collapses; the box keeps its size so nothing reflows. */
const labelMotion = "transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]";

const chromeButton = cx("inline-flex size-8 shrink-0 items-center justify-center rounded-sm text-sidebar-fg-muted hover:bg-sidebar-hover hover:text-sidebar-fg [&_svg]:size-4", colorMotion, focus);

/**
 * Main navigation. The active item gets a raised pill with a small accent bar; one pill slides
 * between items as the route changes (transform only, collapses under reduced motion).
 */
export function NavList({ pathname, reviewCount, collapsed }: { pathname: string; reviewCount: number; collapsed: boolean }) {
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);

  // Position the shared pill on the active link. DOM-only (no state), so it never re-renders.
  useLayoutEffect(() => {
    const pill = pillRef.current;
    const target = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!pill) return;
    if (!target) {
      pill.style.opacity = "0";
      return;
    }
    const first = pill.dataset.ready !== "true";
    if (first) pill.style.transition = "none";
    pill.style.transform = `translateY(${target.offsetTop}px)`;
    pill.style.opacity = "1";
    if (first) {
      void pill.offsetHeight; // commit the start position before re-enabling transitions
      pill.style.transition = "";
      pill.dataset.ready = "true";
    }
  }, [pathname]);

  return (
    <nav ref={navRef} aria-label="Main" className="relative flex flex-col gap-3">
      {SECTIONS.map((section) => (
        <div key={section.id} data-nav-section className="flex flex-col gap-0.5">
          {section.label && (
            <div className="relative flex h-7 items-end px-3 pb-1">
              <span aria-hidden={collapsed || undefined} className={cx("text-label text-sidebar-fg-muted", labelMotion, collapsed && "-translate-x-1 opacity-0")}>
                {section.label}
              </span>
              <span aria-hidden className={cx("absolute inset-x-3 bottom-2.5 h-px bg-sidebar-line", "transition-opacity duration-200", collapsed ? "opacity-100" : "opacity-0")} />
            </div>
          )}
          {NAV_ITEMS.filter((i) => i.section === section.id).map(({ href, label, icon: Icon, exact }) => {
            const active = isActive(pathname, href, exact);
            const count = href === "/app/requests" && reviewCount > 0 ? reviewCount : undefined;
            return (
              <Link
                key={href}
                href={href}
                data-nav-item
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? (count ? `${label}, ${count} need review` : label) : undefined}
                title={collapsed ? label : undefined}
                className={cx(
                  "group relative z-10 flex h-10 items-center gap-3 rounded-md px-3 text-base motion-safe:active:scale-[0.98] [&_svg]:size-4 [&_svg]:shrink-0",
                  "transition-[color,background-color,transform] duration-150 ease-out",
                  focus,
                  active ? "font-medium text-fg-inverse" : "text-sidebar-fg-muted hover:bg-sidebar-hover hover:text-sidebar-fg",
                )}
              >
                <Icon aria-hidden className={cx(colorMotion, active ? "text-sidebar-accent" : "text-sidebar-fg-muted group-hover:text-sidebar-fg")} />
                <span aria-hidden={collapsed || undefined} className={cx("flex min-w-0 flex-1 items-center gap-3", labelMotion, collapsed && "-translate-x-1 opacity-0")}>
                  <span className="flex-1 truncate">{label}</span>
                  {count !== undefined && <span className="tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-sm font-medium text-fg-inverse">{count}</span>}
                </span>
                {count !== undefined && (
                  <span aria-hidden className={cx("absolute left-7 top-2 size-2 rounded-full bg-accent ring-2 ring-sidebar transition-[opacity,transform] duration-200", collapsed ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
                )}
              </Link>
            );
          })}
        </div>
      ))}
      {/* Last child so the drawer stagger can count sections with :nth-child. */}
      <span
        ref={pillRef}
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-10 rounded-md bg-sidebar-active opacity-0 shadow-[inset_0_1px_0_var(--color-sidebar-edge)] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
      >
        <span className="absolute inset-y-3 left-0 w-0.75 rounded-full bg-sidebar-accent" />
      </span>
    </nav>
  );
}

/** Signed-in person + sign out. A soft raised card when expanded; avatar over sign-out when collapsed. */
export function SidebarProfile({ name, role, signOutAction, collapsed }: { name: string; role: string; signOutAction: () => Promise<void>; collapsed: boolean }) {
  return (
    <div className="shrink-0 p-3">
      <div className={cx("flex items-center gap-3 rounded-lg", colorMotion, collapsed ? "flex-col py-1" : "bg-sidebar-hover p-2 shadow-[inset_0_0_0_1px_var(--color-sidebar-edge)]")}>
        <Avatar name={name} size="md" />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <div className="truncate text-base font-medium text-sidebar-fg">{name}</div>
            <div className="truncate text-sm text-sidebar-fg-muted">{role}</div>
          </div>
        )}
        <form action={signOutAction}>
          <button type="submit" aria-label="Sign out" title="Sign out" className={chromeButton}>
            <LogOut aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}

/** "Local developer sign-in" notice. A labelled amber dot when the sidebar is collapsed. */
export function LocalModeNotice({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    return (
      <p title="Local developer sign-in" className="flex shrink-0 justify-center pb-1">
        <span aria-hidden className="size-2 rounded-full bg-warning" />
        <span className="sr-only">Local developer sign-in</span>
      </p>
    );
  }
  return (
    <p className="mx-3 flex shrink-0 items-center gap-2 rounded-sm bg-warning/10 px-3 py-1.5 text-sm font-medium text-warning shadow-[inset_0_0_0_1px_var(--color-sidebar-edge)]">
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-warning" />
      Local developer sign-in
    </p>
  );
}

/** Dark ink navigation. Expanded (labels) or collapsed (icons); the same body is used in the mobile drawer. */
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
        // Collapsed width (64) = 12px gutter + 40px item, so icons stay put while the width animates.
        "bg-sidebar-surface sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden text-sidebar-fg lg:flex",
        "transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        collapsed ? "w-16" : "w-64",
      )}
    >
      <div className="relative flex h-topbar shrink-0 items-center px-3">
        <Link
          href="/app"
          aria-label="Phone Planner overview"
          inert={collapsed}
          className={cx("rounded-sm p-1", focus, labelMotion, collapsed && "-translate-x-2 opacity-0")}
        >
          <TranTechLogo tone="dark" className="h-8 w-auto" />
        </Link>
        {/* Anchored 16px from the right edge: it rides the edge while the width animates and ends centred at 64px. */}
        <button type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} onClick={onToggle} className={cx(chromeButton, "absolute right-4 top-1/2 -translate-y-1/2")}>
          {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
        </button>
        <span aria-hidden className="absolute inset-x-3 bottom-0 h-px bg-sidebar-line" />
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4">
        <NavList pathname={pathname} reviewCount={reviewCount} collapsed={collapsed} />
      </div>
      {localMode && <LocalModeNotice collapsed={collapsed} />}
      <SidebarProfile name={name} role={role} signOutAction={signOutAction} collapsed={collapsed} />
    </aside>
  );
}
