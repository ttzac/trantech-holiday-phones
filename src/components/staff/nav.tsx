"use client";

import { Activity, CalendarDays, Building2, Inbox, LayoutGrid, LogOut, Megaphone, Menu, MessageSquareText, Settings, X } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Dialog, Modal, ModalOverlay, Tooltip, TooltipTrigger, Button as AriaButton } from "react-aria-components";
import { TranTechLogo } from "@/components/brand/logo";
import { cx } from "@/components/ui";
import { useGlide } from "@/components/ui/glide";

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

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/**
 * Immediate feedback while a navigation is in flight (slow network, or the route shell wasn't
 * prefetched yet): a cyan edge on the clicked item. Delayed by animate-appear so quick
 * navigations don't flicker.
 */
function PendingMark() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span aria-hidden data-pending className="absolute inset-y-2 left-0 w-0.5 animate-appear rounded-full bg-accent" />;
}

/** The active highlight glides from the previous item to the new one. */
function NavList({ pathname, reviewCount }: { pathname: string; reviewCount: number }) {
  const indicator = useGlide<HTMLSpanElement>(pathname);
  return (
    <nav aria-label="Main" className="isolate flex flex-col gap-0.5">
      {items.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cx("relative flex h-9 items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-[14px] transition-colors duration-150", active ? "font-medium text-ink" : "text-ink-2 hover:bg-[rgb(12_14_41/0.04)] hover:text-ink has-[[data-pending]]:bg-[rgb(12_14_41/0.04)] has-[[data-pending]]:text-ink")}>
            {active && <span ref={indicator} aria-hidden className="absolute inset-0 -z-10 rounded-[var(--radius-control)] bg-surface shadow-[var(--shadow-hairline)] ring-1 ring-line" />}
            <Icon size={16} strokeWidth={1.5} aria-hidden className={cx("transition-colors duration-200", active ? "text-brand" : "text-subtle")} />
            <span className="flex-1">{label}</span>
            {href === "/app/requests" && reviewCount > 0 && <span className="tabular text-[12px] font-medium text-muted">{reviewCount}</span>}
            <PendingMark />
          </Link>
        );
      })}
    </nav>
  );
}

export function StaffNav({ name, role, counts, signOutAction, localMode }: { name: string; role: string; counts: { review: number }; signOutAction: () => Promise<void>; localMode: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Close the mobile menu after navigating.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  const nav = <NavList pathname={pathname} reviewCount={counts.review} />;

  const footer = (
    <div className="border-t border-line pt-3">
      {localMode && <p className="mx-3 mb-3 rounded-[6px] bg-warning-soft px-2 py-1 text-[11px] font-medium text-warning">Local developer sign-in</p>}
      <div className="flex items-center gap-2.5 px-2">
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-[12px] font-medium text-white">
          {initials(name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium leading-tight text-ink">{name}</p>
          <p className="truncate text-[12px] leading-tight text-muted">{role}</p>
        </div>
        <form action={signOutAction}>
          <TooltipTrigger delay={400} closeDelay={0}>
            <AriaButton type="submit" aria-label="Sign out" className="flex size-8 items-center justify-center rounded-[var(--radius-control)] text-subtle outline-none transition-colors hover:bg-[rgb(12_14_41/0.05)] hover:text-ink data-[focus-visible]:outline-2 data-[focus-visible]:outline-accent">
              <LogOut size={16} strokeWidth={1.5} aria-hidden />
            </AriaButton>
            <Tooltip placement="top" offset={6} className="overlay rounded-[6px] bg-ink px-2 py-1 text-[12px] font-medium text-white [--pop-y:2px]">
              Sign out
            </Tooltip>
          </TooltipTrigger>
        </form>
      </div>
    </div>
  );

  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col gap-6 border-r border-line px-3 py-5 lg:flex">
        <Link href="/app" className="px-3" aria-label="Phone Planner overview">
          <TranTechLogo className="h-8 w-auto" />
        </Link>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        {footer}
      </aside>

      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/95 px-4 backdrop-blur lg:hidden">
        <Link href="/app" aria-label="Phone Planner overview">
          <TranTechLogo className="h-7 w-auto" />
        </Link>
        <button type="button" onClick={() => setOpen(true)} className="flex size-9 items-center justify-center rounded-[var(--radius-control)] hover:bg-sunken" aria-label="Open menu" aria-expanded={open}>
          <Menu size={20} strokeWidth={1.5} />
        </button>
      </div>
      <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="fixed inset-0 z-40 bg-[rgb(12_14_41/0.3)] data-[entering]:animate-fade data-[exiting]:animate-fade-out lg:hidden">
        <Modal className="absolute inset-y-0 left-0 flex w-[280px] flex-col bg-canvas shadow-[var(--shadow-overlay)] outline-none data-[entering]:animate-drawer data-[exiting]:animate-drawer-out">
          <Dialog aria-label="Menu" className="flex h-full flex-col gap-6 px-3 py-4 outline-none">
            <div className="flex items-center justify-between px-3">
              <TranTechLogo className="h-7 w-auto" />
              <AriaButton slot="close" onPress={() => setOpen(false)} className="flex size-9 items-center justify-center rounded-[var(--radius-control)] outline-none hover:bg-sunken data-[focus-visible]:outline-2 data-[focus-visible]:outline-accent" aria-label="Close menu">
                <X size={18} strokeWidth={1.5} />
              </AriaButton>
            </div>
            <div className="flex-1 overflow-y-auto">{nav}</div>
            {footer}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
}
