"use client";

import { ArrowLeft, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { useSelectedLayoutSegment, useSearchParams } from "next/navigation";
import { createContext, Suspense, useContext, useMemo, useState, type ReactNode } from "react";
import { cx } from "@/utils/cx";
import { RequestInbox } from "./request-inbox";
import { ToastProvider } from "./shared";

const PaneContext = createContext<{ inboxHidden: boolean; toggleInbox: () => void }>({ inboxHidden: false, toggleInbox: () => {} });

/** Back to the list on narrow screens (keeps the filters), and show/hide the list on small desktops. */
export function PaneControls() {
  const { inboxHidden, toggleInbox } = useContext(PaneContext);
  const search = useSearchParams();
  const params = new URLSearchParams();
  for (const k of ["view", "campaign", "q"]) {
    const v = search.get(k);
    if (v) params.set(k, v);
  }
  const s = params.toString();
  const btn = "inline-flex h-8 items-center gap-1.5 rounded-sm px-2 text-sm font-medium text-fg-secondary outline-none transition-colors duration-100 hover:bg-muted hover:text-fg focus-visible:shadow-focus";
  return (
    <div className="flex items-center gap-1">
      <Link href={`/app/requests${s ? `?${s}` : ""}`} className={cx(btn, "lg:hidden")}>
        <ArrowLeft aria-hidden className="size-4" /> All requests
      </Link>
      <button type="button" onClick={toggleInbox} aria-pressed={inboxHidden} className={cx(btn, "hidden lg:inline-flex")}>
        {inboxHidden ? <PanelLeftOpen aria-hidden className="size-4" /> : <PanelLeftClose aria-hidden className="size-4" />}
        <span className="sr-only">{inboxHidden ? "Show request list" : "Hide request list"}</span>
      </button>
    </div>
  );
}

/**
 * The Requests workspace: inbox + detail side by side on desktop, one at a time below that.
 * The inbox lives in the layout, so it stays mounted (with its scroll position and loaded pages)
 * while the detail pane changes with the URL.
 */
export function RequestWorkspace({ children }: { children: ReactNode }) {
  const selectedId = useSelectedLayoutSegment();
  const [inboxHidden, setInboxHidden] = useState(false);
  const ctx = useMemo(() => ({ inboxHidden, toggleInbox: () => setInboxHidden((h) => !h) }), [inboxHidden]);
  return (
    <ToastProvider>
      <PaneContext.Provider value={ctx}>
        <div className="flex h-full min-h-0 bg-app">
          <Suspense fallback={<div className="hidden w-[360px] shrink-0 border-r border-line bg-surface lg:block" />}>
            <RequestInbox
              selectedId={selectedId}
              className={cx(selectedId ? "hidden w-full shrink-0 lg:flex lg:w-[280px] xl:w-[300px]" : "flex w-full min-w-0 flex-1 lg:border-r-0", inboxHidden && selectedId && "lg:hidden")}
            />
          </Suspense>
          <div className={cx("min-h-0 min-w-0 flex-1 flex-col", selectedId ? "flex" : "hidden")}>{children}</div>
        </div>
      </PaneContext.Provider>
    </ToastProvider>
  );
}
