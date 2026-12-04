"use client";

import { Activity, Building2, CalendarDays, ChevronRight, Inbox, LayoutGrid, LogOut, Megaphone, Menu as MenuIcon, MessageSquareText, PanelLeftClose, PanelLeftOpen, Settings, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { TranTechLogo } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/avatar";
import { Counter } from "@/components/ui/counter";
import { IconButton } from "@/components/ui/icon-button";
import { NavCollapsedContext, navItemClass } from "@/components/ui/nav-item";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { cx } from "@/utils/cx";

const items = [
  { href: "/app", label: "Overview", icon: LayoutGrid, exact: true },
  { href: "/app/requests", label: "Requests", icon: Inbox },
  { href: "/app/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/app/clients", label: "Clients", icon: Building2 },
  { href: "/app/holidays", label: "Holiday calendar", icon: CalendarDays },
  { href: "/app/templates", label: "Greeting templates", icon: MessageSquareText },
  { href: "/app/activity", label: "Activity", icon: Activity },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
}

function NavList({ pathname, reviewCount, collapsed }: { pathname: string; reviewCount: number; collapsed: boolean }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map(({ href, label, icon: Icon, exact }) => {
        const active = isActive(pathname, href, exact);
        const count = href === "/app/requests" && reviewCount > 0 ? reviewCount : undefined;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            aria-label={collapsed ? (count ? `${label}, ${count} awaiting review` : label) : undefined}
            title={collapsed ? label : undefined}
            className={navItemClass({ active, collapsed })}
          >
            <Icon aria-hidden />
            {!collapsed && (
              <>
                <span className="flex-1 truncate">{label}</span>
                {count !== undefined && <Counter tone="alert">{count}</Counter>}
              </>
            )}
            {collapsed && count !== undefined && <span aria-hidden className="absolute right-2.5 top-2 size-2 rounded-full bg-error ring-2 ring-app" />}
          </Link>
        );
      })}
    </nav>
  );
}

function Profile({ name, role, signOutAction, collapsed }: { name: string; role: string; signOutAction: () => Promise<void>; collapsed: boolean }) {
  return (
    <div className={cx("flex shrink-0 items-center gap-3 border-t border-line py-4", collapsed ? "flex-col px-2" : "px-4")}>
      <Avatar name={name} size="md" />
      {!collapsed && (
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-medium text-fg">{name}</div>
          <div className="truncate text-sm text-fg-muted">{role}</div>
        </div>
      )}
      <form action={signOutAction}>
        <TooltipTrigger delay={400} closeDelay={0}>
          <IconButton type="submit" variant="ghost" size="sm" aria-label="Sign out">
            <LogOut />
          </IconButton>
          <Tooltip placement="top">Sign out</Tooltip>
        </TooltipTrigger>
      </form>
    </div>
  );
}

export function StaffShell({ name, role, counts, signOutAction, localMode, children }: { name: string; role: string; counts: { review: number }; signOutAction: () => Promise<void>; localMode: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  // Close the mobile menu after navigating.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  const current = [...items].reverse().find((i) => isActive(pathname, i.href, i.exact)) ?? items[0];
  const CurrentIcon = current.icon;

  const localBadge = localMode && <p className="mx-4 mb-3 rounded-sm bg-warning-soft px-2 py-1.5 text-sm font-medium text-warning-text">Local developer sign-in</p>;

  return (
    <div className="flex min-h-dvh bg-app">
      <NavCollapsedContext.Provider value={collapsed}>
        <aside
          className={cx(
            "sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden border-r border-line bg-app transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex",
            collapsed ? "w-[72px]" : "w-sidebar",
          )}
        >
          <div className={cx("flex h-topbar shrink-0 items-center border-b border-line", collapsed ? "justify-center px-2" : "justify-between px-4")}>
            {!collapsed && (
              <Link href="/app" aria-label="Phone Planner overview" className="rounded-sm p-1 outline-none focus-visible:shadow-focus">
                <TranTechLogo className="h-8 w-auto" />
              </Link>
            )}
            <IconButton variant="ghost" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onPress={() => setCollapsed((c) => !c)}>
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </IconButton>
          </div>
          <div className={cx("flex-1 overflow-y-auto overflow-x-hidden py-3", collapsed ? "px-3" : "px-4")}>
            <NavList pathname={pathname} reviewCount={counts.review} collapsed={collapsed} />
          </div>
          {!collapsed && localBadge}
          <Profile name={name} role={role} signOutAction={signOutAction} collapsed={collapsed} />
        </aside>
      </NavCollapsedContext.Provider>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-topbar shrink-0 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6">
          <IconButton variant="ghost" aria-label="Open menu" aria-expanded={open} className="lg:hidden" onPress={() => setOpen(true)}>
            <MenuIcon />
          </IconButton>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-base">
            <span aria-hidden className="hidden text-fg-secondary sm:block [&_svg]:size-4 [&_svg]:shrink-0">
              <CurrentIcon />
            </span>
            <span className="hidden text-fg-secondary sm:inline">Phone Planner</span>
            <ChevronRight aria-hidden className="hidden size-3.5 text-fg-disabled sm:block" />
            <span aria-current="page" className="truncate font-medium text-fg">
              {current.label}
            </span>
          </nav>
        </header>
        <main className="min-w-0 flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-8">
          <div className="mx-auto max-w-[1280px]">{children}</div>
        </main>
      </div>

      <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="fixed inset-0 z-50 bg-inverse/30 backdrop-blur-[1px] lg:hidden">
        <Modal className="absolute inset-y-0 left-0 flex w-[288px] max-w-[85vw] flex-col bg-app shadow-popover outline-none">
          <Dialog aria-label="Menu" className="flex h-full flex-col outline-none">
            <div className="flex h-topbar shrink-0 items-center justify-between border-b border-line px-4">
              <TranTechLogo className="h-7 w-auto" />
              <IconButton variant="ghost" aria-label="Close menu" onPress={() => setOpen(false)}>
                <X />
              </IconButton>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3">
              <NavList pathname={pathname} reviewCount={counts.review} collapsed={false} />
            </div>
            {localBadge}
            <Profile name={name} role={role} signOutAction={signOutAction} collapsed={false} />
          </Dialog>
        </Modal>
      </ModalOverlay>
    </div>
  );
}
