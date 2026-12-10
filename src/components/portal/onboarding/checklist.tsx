"use client";

import { motion, useReducedMotion } from "motion/react";
import { Check } from "lucide-react";
import { cx } from "@/utils/cx";

export type ChecklistItem = { id: string; label: string; done: boolean; onPress: () => void };

/**
 * "Your holiday arrangements": three things to do, ticked from the real draft (never from the tour).
 * Each open item does that thing. The caller hides it once everything has been sent.
 */
export function Checklist({ items }: { items: ChecklistItem[] }) {
  const reduce = useReducedMotion() ?? false;
  const doneCount = items.filter((i) => i.done).length;
  const nextId = items.find((i) => !i.done)?.id;
  return (
    <section aria-labelledby="setup-title" data-tour-id="checklist" className="shrink-0 border-b border-line bg-surface px-4 py-2 sm:px-6 sm:py-3 print:hidden">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="setup-title" className="text-base font-medium text-fg">
          Your holiday arrangements
        </h2>
        <p className="text-sm text-fg-muted">
          <span className="tabular">{doneCount}</span> of <span className="tabular">{items.length}</span> done
        </p>
      </div>
      <ol className="mt-2 grid gap-1 sm:grid-cols-3 sm:gap-3">
        {items.map((item, i) => (
          <li key={item.id} className={cx(item.id !== nextId && nextId !== undefined && "max-sm:hidden")}>
            <button
              type="button"
              onClick={item.onPress}
              aria-label={item.done ? `${item.label}, done. Change` : `${item.label}. Do this now`}
              className={cx(
                "flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-base outline-none transition-colors focus-visible:shadow-focus motion-reduce:transition-none hover:bg-subtle",
                item.done ? "text-fg-secondary" : "text-fg",
                item.id === nextId && "font-medium",
              )}
            >
              <span aria-hidden className={cx("flex size-5 shrink-0 items-center justify-center rounded-full border", item.done ? "border-success bg-success text-fg-inverse" : item.id === nextId ? "border-accent text-accent" : "border-line-strong text-fg-muted")}>
                {item.done ? (
                  <motion.span initial={reduce ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={reduce ? { duration: 0 } : { duration: 0.15 }} className="flex">
                    <Check className="size-3.5" strokeWidth={3} />
                  </motion.span>
                ) : (
                  <span className="text-xs tabular">{i + 1}</span>
                )}
              </span>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
