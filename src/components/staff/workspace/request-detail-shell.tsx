"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AnimatedTabs, type TabDef } from "./animated-tabs";
import { ContextualActionBar } from "./contextual-action-bar";
import { REQUEST_CHANGED_EVENT, type RequestChange } from "./shared";

type BarProps = Omit<ComponentProps<typeof ContextualActionBar>, "activeTab" | "onTab">;

/**
 * The detail pane frame. Header and tab strip stay put, the panel area scrolls, and the action bar is pinned
 * to the bottom. Every panel is rendered by the server and stays mounted so half-typed forms survive a tab
 * switch; the active tab is mirrored to `?tab=` with replaceState (no navigation, no refetch).
 */
export function RequestDetailShell({ header, banners, tabs, defaultTab, bar, change }: { header: ReactNode; banners?: ReactNode; tabs: TabDef[]; defaultTab: string; bar: BarProps; change: RequestChange }) {
  const uid = useId();
  const [active, setActive] = useState(tabs.some((t) => t.id === defaultTab) ? defaultTab : tabs[0]!.id);
  const scroller = useRef<HTMLDivElement>(null);

  function select(id: string) {
    setActive(id);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url);
    scroller.current?.scrollTo({ top: 0 });
  }

  // Tell the inbox when this request's status or assignee changed (after the first render).
  const first = useRef<string | null>(null);
  const sig = `${change.implementationStatus}|${change.responseStatus}|${change.assignedName ?? ""}`;
  useEffect(() => {
    if (first.current === null) {
      first.current = sig;
      return;
    }
    if (first.current !== sig) {
      first.current = sig;
      window.dispatchEvent(new CustomEvent<RequestChange>(REQUEST_CHANGED_EVENT, { detail: change }));
    }
  }, [sig, change]);

  return (
    <div className="pane-enter flex h-full min-h-0 flex-col bg-app">
      <div className="shrink-0 border-b border-line bg-surface px-4 pt-3 sm:px-6">
        {header}
        <AnimatedTabs tabs={tabs} active={active} onChange={select} idPrefix={uid} className="-mx-1 mt-2" />
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex max-w-[960px] flex-col gap-4 px-4 py-5 sm:px-6">
          {banners}
          {tabs.map((t) => (
            <div key={t.id} role="tabpanel" id={`${uid}-panel-${t.id}`} aria-labelledby={`${uid}-tab-${t.id}`} hidden={t.id !== active} tabIndex={-1} className="tab-panel outline-none">
              {t.content}
            </div>
          ))}
        </div>
      </div>

      <ContextualActionBar {...bar} activeTab={active} onTab={select} />
    </div>
  );
}
