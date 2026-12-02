"use client";

import { Activity, CalendarDays, Building2, Inbox, LayoutGrid, LogOut, Megaphone, Menu, MessageSquareText, Settings, X } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { TranTechLogo } from "@/components/brand/logo";
import { cx } from "@/components/ui";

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

export function StaffNav({ name, role, counts, signOutAction, localMode }: { name: string; role: string; counts: { review: number }; signOutAction: () => Promise<void>; localMode: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Close the mobile menu after navigating.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cx("relative flex h-9 items-center gap-2.5 rounded-[var(--radius-control)] px-3 text-[14px] transition-[background-color,color,box-shadow] duration-150", active ? "bg-surface font-medium text-ink shadow-[var(--shadow-hairline)] ring-1 ring-line" : "text-ink-2 hover:bg-[rgb(12_14_41/0.04)] hover:text-ink has-[[data-pending]]:bg-[rgb(12_14_41/0.04)] has-[[data-pending]]:text-ink")}>
            <Icon size={16} strokeWidth={1.5} aria-hidden className={cx("transition-colors duration-150", active ? "text-brand" : "text-subtle")} />
            <span className="flex-1">{label}</span>
            {href === "/app/requests" && counts.review > 0 && <span className="tabular text-[12px] font-medium text-muted">{counts.review}</span>}
            <PendingMark />
          </Link>
        );
      })}
    </nav>
  );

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
          <button type="submit" title="Sign out" aria-label="Sign out" className="flex size-8 items-center justify-center rounded-[var(--radius-control)] text-subtle transition-colors hover:bg-[rgb(12_14_41/0.05)] hover:text-ink">
            <LogOut size={16} strokeWidth={1.5} aria-hidden />
          </button>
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
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-[rgb(12_14_41/0.3)] animate-fade" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[280px] flex-col gap-6 bg-canvas px-3 py-4 shadow-[var(--shadow-overlay)] animate-drawer">
            <div className="flex items-center justify-between px-3">
              <TranTechLogo className="h-7 w-auto" />
              <button type="button" onClick={() => setOpen(false)} className="flex size-9 items-center justify-center rounded-[var(--radius-control)] hover:bg-sunken" aria-label="Close menu">
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{nav}</div>
            {footer}
          </div>
        </div>
      )}
    </>
  );
}
