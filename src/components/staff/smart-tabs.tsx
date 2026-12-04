"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/utils/cx";

export interface SmartTab {
  id: string;
  label: string;
  /** Small count or progress shown beside the label ("3", "2/7"). */
  badge?: string | number | null;
  /** Draws attention to the badge (something needs doing). */
  attention?: boolean;
  content: ReactNode;
}

/**
 * Minimal tab bar for detail pages. Every panel is rendered by the server and stays mounted
 * (so half-typed forms survive a tab switch); only the selected one is shown.
 * The selected tab is mirrored to `?tab=` with replaceState — no navigation, no refetch.
 */
export function SmartTabs({ tabs, defaultTab, param = "tab" }: { tabs: SmartTab[]; defaultTab: string; param?: string }) {
  const uid = useId();
  const [active, setActive] = useState(tabs.some((t) => t.id === defaultTab) ? defaultTab : tabs[0]!.id);
  const listRef = useRef<HTMLDivElement>(null);
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const [bar, setBar] = useState<{ x: number; w: number } | null>(null);
  const [armed, setArmed] = useState(false);

  const measure = useCallback(() => {
    const el = refs.current.get(active);
    if (el) setBar({ x: el.offsetLeft, w: el.offsetWidth });
  }, [active]);

  useLayoutEffect(measure, [measure, tabs.length]);
  useEffect(() => {
    // Only animate the indicator after first paint so it doesn't slide in from 0.
    const f = requestAnimationFrame(() => setArmed(true));
    const list = listRef.current;
    const ro = list ? new ResizeObserver(measure) : null;
    if (list && ro) ro.observe(list);
    return () => {
      cancelAnimationFrame(f);
      ro?.disconnect();
    };
  }, [measure]);

  // Keep the active tab in view in the scrollable bar on narrow screens.
  useEffect(() => {
    refs.current.get(active)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [active]);

  function select(id: string) {
    setActive(id);
    const url = new URL(window.location.href);
    url.searchParams.set(param, id);
    window.history.replaceState(window.history.state, "", url);
  }

  function onKeyDown(e: KeyboardEvent) {
    const i = tabs.findIndex((t) => t.id === active);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const t = tabs[next]!;
    select(t.id);
    refs.current.get(t.id)?.focus();
  }

  return (
    <div>
      <div className="sticky top-0 z-10 -mx-1 bg-app/85 px-1 backdrop-blur-md">
        <div
          ref={listRef}
          role="tablist"
          aria-label="Request sections"
          onKeyDown={onKeyDown}
          className="relative flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map((t) => {
            const selected = t.id === active;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  if (el) refs.current.set(t.id, el);
                  else refs.current.delete(t.id);
                }}
                id={`${uid}-tab-${t.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls={`${uid}-panel-${t.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => select(t.id)}
                className={cx(
                  "group relative flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-t-md px-3.5 text-base font-medium outline-none transition-colors duration-200",
                  "focus-visible:shadow-focus motion-safe:active:scale-[0.97] motion-safe:transition-[color,transform]",
                  selected ? "text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {t.label}
                {t.badge != null && t.badge !== "" && (
                  <span
                    className={cx(
                      "tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-medium transition-colors duration-200",
                      t.attention ? "bg-accent-soft text-accent-text" : selected ? "bg-muted text-fg-secondary" : "bg-subtle text-fg-muted",
                    )}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
          {bar && (
            <span
              aria-hidden
              className={cx("pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-fg will-change-transform", armed && "motion-safe:transition-[transform,width] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.32,0.72,0,1)]")}
              style={{ width: bar.w, transform: `translateX(${bar.x}px)` }}
            />
          )}
        </div>
      </div>

      <div className="pt-6">
        {tabs.map((t) => (
          <div
            key={t.id}
            role="tabpanel"
            id={`${uid}-panel-${t.id}`}
            aria-labelledby={`${uid}-tab-${t.id}`}
            hidden={t.id !== active}
            tabIndex={-1}
            className="tab-panel outline-none"
          >
            {t.content}
          </div>
        ))}
      </div>
    </div>
  );
}
