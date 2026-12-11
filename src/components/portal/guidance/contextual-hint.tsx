"use client";

import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Popover } from "react-aria-components";
import { Button } from "@/components/ui/button";
import { spring } from "@/lib/motion";
import { findTarget, waitForTarget, type Hint } from "./registry";

const DELAY_MS = 700;

/**
 * A small, non-blocking hint anchored to a real control. It never traps focus, never dims the page
 * and never covers the control it describes (it flips away from it). It waits for its target, and
 * goes away if the target does.
 */
export function ContextualHint({ hint, onDismiss, onTour, onHide }: { hint: Hint; onDismiss: () => void; onTour: () => void; onHide: () => void }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      void waitForTarget(hint.target, 2500, ac.signal).then((el) => {
        ref.current = el;
        if (!ac.signal.aborted) setTarget(el);
      });
    }, DELAY_MS);
    // If the target is replaced or removed (navigation, re-render), look again; if it's gone, hide.
    const watch = window.setInterval(() => {
      if (ref.current && !ref.current.isConnected) {
        const next = findTarget(hint.target);
        ref.current = next;
        setTarget(next);
      }
    }, 400);
    return () => {
      ac.abort();
      window.clearTimeout(timer);
      window.clearInterval(watch);
      ref.current = null;
    };
  }, [hint.target]);

  if (!target) return null;
  return (
    <>
    <span role="status" className="sr-only">{hint.title}. {hint.description}</span>
    <Popover triggerRef={ref} isOpen isNonModal placement={hint.side} offset={14} crossOffset={0} shouldFlip containerPadding={12} onOpenChange={(open) => !open && onDismiss()} className="z-50 max-w-[min(21rem,calc(100vw-1.5rem))] outline-none">
      <motion.div initial={{ opacity: 0, y: hint.side === "bottom" ? -6 : 6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring} role="group" aria-label={`Hint: ${hint.title}`} className="rounded-xl border border-line bg-surface p-4 shadow-popover">
        <p className="text-base font-semibold text-fg">{hint.title}</p>
        <p className="mt-1 text-sm leading-snug text-fg-secondary">{hint.description}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button size="sm" variant="primary" onPress={onDismiss}>Got it</Button>
          <Button variant="secondary" size="sm" onPress={onTour}>Take the tour</Button>
          <Button variant="ghost" size="sm" onPress={onHide} className="text-fg-secondary">Hide these hints</Button>
        </div>
      </motion.div>
    </Popover>
    </>
  );
}
