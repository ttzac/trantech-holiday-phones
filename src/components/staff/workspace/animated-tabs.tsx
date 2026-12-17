"use client";

import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/utils/cx";
import { DURATION, EASE } from "./shared";

export interface TabDef {
  id: string;
  label: string;
  /** Small count or progress beside the label ("3", "2/7"). */
  badge?: string | number | null;
  /** Draws attention to the badge (something needs doing). */
  attention?: boolean;
  content: ReactNode;
}

/** Tab strip with a sliding indicator (transform only). Roving focus, Home/End/arrow keys. */
export function AnimatedTabs({ tabs, active, onChange, idPrefix, className }: { tabs: TabDef[]; active: string; onChange: (id: string) => void; idPrefix: string; className?: string }) {
  const group = useId();
  const reduce = useReducedMotion();
  const refs = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    refs.current.get(active)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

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
    onChange(t.id);
    refs.current.get(t.id)?.focus();
  }

  return (
    <LayoutGroup id={group}>
      <div role="tablist" aria-label="Request sections" onKeyDown={onKeyDown} className={cx("relative flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
        {tabs.map((t) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                if (el) refs.current.set(t.id, el);
                else refs.current.delete(t.id);
              }}
              id={`${idPrefix}-tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(t.id)}
              className={cx(
                "relative flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-t-md px-3.5 text-base font-medium outline-none transition-colors duration-100",
                "focus-visible:shadow-focus motion-safe:active:scale-[0.97]",
                selected ? "text-fg" : "text-fg-muted hover:text-fg",
              )}
            >
              {t.label}
              {t.badge != null && t.badge !== "" && (
                <span className={cx("tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-medium", t.attention ? "bg-accent-soft text-accent-text" : selected ? "bg-muted text-fg-secondary" : "bg-subtle text-fg-muted")}>{t.badge}</span>
              )}
              {selected && (
                <motion.span
                  layoutId="tab-indicator"
                  aria-hidden
                  transition={{ duration: reduce ? 0 : DURATION.tabs, ease: EASE }}
                  className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent"
                />
              )}
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
