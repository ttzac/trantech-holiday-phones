"use client";

import { ChevronRight, Menu as MenuIcon, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { TranTechLogo } from "@/components/brand/logo";
import { IconButton } from "@/components/ui/icon-button";
import { cx } from "@/utils/cx";
import { isActive, LocalModeNotice, NAV_ITEMS, NavigationSidebar, NavList, SidebarProfile } from "./navigation-sidebar";

const STORAGE_KEY = "ttpp.nav.collapsed";

/**
 * The staff application frame: quiet light navigation + content on the plain app background. The Requests workspace runs full-bleed
 * (it has its own panels); every other page keeps the padded page layout.
 */
export function StaffShell({ name, role, counts, signOutAction, localMode, children }: { name: string; role: string; counts: { review: number }; signOutAction: () => Promise<void>; localMode: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const workspace = pathname === "/app/requests" || pathname.startsWith("/app/requests/");
  const overview = pathname === "/app";
  // Tools that need room (side-by-side editor and preview) use the whole width instead of the centred column.
  const wide = overview || pathname === "/app/settings/email-templates";
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  // Remember the person's choice; without one, small desktops start collapsed.
  useEffect(() => {
    const small = window.matchMedia("(max-width: 1279px)");
    const stored = window.localStorage.getItem(STORAGE_KEY);
    /* Syncing from browser-only external state after hydration (a server render cannot know it). */
    /* eslint-disable react-hooks/set-state-in-effect */
    if (stored !== null) {
      setCollapsed(stored === "1");
      return;
    }
    setCollapsed(small.matches);
    /* eslint-enable react-hooks/set-state-in-effect */
    const onChange = (e: MediaQueryListEvent) => setCollapsed(e.matches);
    small.addEventListener("change", onChange);
    return () => small.removeEventListener("change", onChange);
  }, []);

  function toggle() {
    const next = !collapsed;
    window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    setCollapsed(next);
  }

  const current = [...NAV_ITEMS].reverse().find((i) => isActive(pathname, i.href, i.exact)) ?? NAV_ITEMS[0];
  const CurrentIcon = current.icon;

  return (
    <div className="flex min-h-dvh bg-app">
      <NavigationSidebar pathname={pathname} reviewCount={counts.review} collapsed={collapsed} onToggle={toggle} name={name} role={role} signOutAction={signOutAction} localMode={localMode} />

      <div className={cx("flex min-w-0 flex-1 flex-col bg-app", workspace && "h-dvh")}>
        {/* Translucent over the workspace background; content scrolls under the blur. */}
        <header className={cx("sticky top-0 z-30 flex h-topbar shrink-0 items-center gap-3 border-b border-line/70 bg-app/75 px-4 backdrop-blur-xl backdrop-saturate-150 sm:px-6", (workspace || overview) && "lg:hidden")}>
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
        {workspace ? (
          <main className="min-h-0 min-w-0 flex-1">{children}</main>
        ) : (
          <main className={cx("min-w-0 flex-1 px-4 pb-16 pt-6 sm:px-6 lg:pt-8", wide ? "lg:px-8" : "lg:px-10")}>
            <div className={wide ? "w-full" : "mx-auto max-w-[1280px]"}>{children}</div>
          </main>
        )}
      </div>

      <ModalOverlay isOpen={open} onOpenChange={setOpen} isDismissable className="overlay-motion fixed inset-0 z-50 bg-inverse/40 backdrop-blur-sm lg:hidden">
        <Modal className="nav-drawer-motion bg-sidebar-surface absolute inset-y-0 left-0 flex w-sidebar max-w-[85vw] flex-col overflow-hidden rounded-r-2xl text-sidebar-fg shadow-popover outline-none">
          <Dialog aria-label="Menu" className="flex h-full flex-col outline-none">
            <div className="relative flex h-topbar shrink-0 items-center justify-between px-4">
              <TranTechLogo tone="dark" className="h-7 w-auto" />
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="inline-flex size-8 items-center justify-center rounded-sm text-sidebar-fg-muted transition-colors duration-150 hover:bg-sidebar-hover hover:text-sidebar-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent"
              >
                <X aria-hidden className="size-4" />
              </button>
              <span aria-hidden className="absolute inset-x-3 bottom-0 h-px bg-sidebar-line" />
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              <NavList pathname={pathname} reviewCount={counts.review} collapsed={false} />
            </div>
            {localMode && <LocalModeNotice collapsed={false} />}
            <SidebarProfile name={name} role={role} signOutAction={signOutAction} collapsed={false} />
          </Dialog>
        </Modal>
      </ModalOverlay>
    </div>
  );
}

export { StaffShell as AppShell };
