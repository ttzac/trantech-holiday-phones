"use client";

import { motion, useReducedMotion, AnimatePresence } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cx } from "@/utils/cx";
import { Illustration } from "./illustrations";
import { STEPS, type StepId } from "./steps";

type Box = { top: number; left: number; width: number; height: number };

const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia("(max-width: 639px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const isPhoneNow = () => window.matchMedia("(max-width: 639px)").matches;

/** The first `data-tour-id` element that is actually on screen (the header actions exist twice: phone and desktop). */
function findTarget(ids: string[]): HTMLElement | null {
  for (const id of ids) {
    for (const el of document.querySelectorAll<HTMLElement>(`[data-tour-id="${id}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

const same = (a: Box | null, b: Box | null) => (a === null || b === null ? a === b : a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

/** Follows the target as the page scrolls, resizes or changes. Missing or hidden targets give null; the tour carries on without a spotlight. */
function useTargetBox(ids: string[], stepKey: string, reduce: boolean) {
  const [box, setBox] = useState<Box | null>(null);
  const idsKey = ids.join("|");

  useEffect(() => {
    let raf = 0;
    let scrolledFor = "";
    const measure = () => {
      const el = findTarget(idsKey.split("|"));
      let next: Box | null = null;
      if (el) {
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight;
        // Bring it into view once per step. "Nearest" so a target already visible never jumps.
        if (scrolledFor !== stepKey && (r.top < 56 || r.bottom > vh - 8) && r.height < vh) {
          scrolledFor = stepKey;
          el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
        } else scrolledFor = stepKey;
        next = { top: r.top, left: r.left, width: r.width, height: r.height };
      }
      setBox((prev) => (same(prev, next) ? prev : next));
    };
    const tick = () => {
      measure();
      raf = window.setTimeout(tick, 120);
    };
    tick();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(raf);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [stepKey, idsKey, reduce]);
  return box;
}

const CARD_W = 360;
const GAP = 14;
const EDGE = 16;

function place(box: Box | null, card: { w: number; h: number }, vw: number, vh: number): { top: number; left: number } {
  const clampX = (x: number) => Math.max(EDGE, Math.min(x, vw - card.w - EDGE));
  const clampY = (y: number) => Math.max(EDGE, Math.min(y, vh - card.h - EDGE));
  if (!box) return { top: clampY((vh - card.h) / 2), left: clampX((vw - card.w) / 2) };
  const large = box.width * box.height > 0.4 * vw * vh;
  if (!large) {
    const right = box.left + box.width + GAP;
    const left = box.left - card.w - GAP;
    const below = box.top + box.height + GAP;
    const above = box.top - card.h - GAP;
    if (below + card.h <= vh - EDGE) return { top: below, left: clampX(box.left + box.width / 2 - card.w / 2) };
    if (right + card.w <= vw - EDGE) return { top: clampY(box.top), left: right };
    if (left >= EDGE) return { top: clampY(box.top), left };
    if (above >= EDGE) return { top: above, left: clampX(box.left + box.width / 2 - card.w / 2) };
  }
  // Too big to sit beside (the calendar): rest on its lower edge, inside it.
  const bottom = Math.min(box.top + box.height, vh);
  return { top: clampY(bottom - card.h - 24), left: clampX(box.left + box.width / 2 - card.w / 2) };
}

/**
 * Spotlight tour over the real portal. The page underneath stays fully usable (the dimming does not catch clicks), so a customer
 * can try what a step describes. It never changes a request: it only moves a highlight and a card around.
 */
export function Tour({ steps, index, onGo, onClose }: { steps: StepId[]; index: number; onGo: (i: number) => void; onClose: (finished: boolean) => void }) {
  const reduce = useReducedMotion() ?? false;
  const phone = useSyncExternalStore(subscribePhone, isPhoneNow, () => false);
  const step = STEPS[steps[index]];
  const last = index === steps.length - 1;
  const titleId = useId();
  const bodyId = useId();
  const box = useTargetBox(step.targets, step.id, reduce);
  const cardRef = useRef<HTMLDivElement>(null);
  const [card, setCard] = useState({ w: CARD_W, h: 300 });
  const [vp, setVp] = useState({ w: 1280, h: 800 });

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () => {
      setCard({ w: el.offsetWidth, h: el.offsetHeight });
      setVp({ w: window.innerWidth, h: window.innerHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [phone]);

  // The main button takes focus on each step (autoFocus on a remounted button), so keyboard and screen-reader users land in the guidance.
  const close = useCallback((finished: boolean) => onClose(finished), [onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) close(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const spring = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 380, damping: 36, mass: 0.9 };
  const large = box ? box.width * box.height > 0.4 * vp.w * vp.h : false;
  const pad = 6;
  const spot = box && !large ? { top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 } : null;
  const ring = box && large ? { top: box.top + 2, left: box.left + 2, width: box.width - 4, height: box.height - 4 } : null;
  const pos = place(box, card, vp.w, vp.h);

  return (
    <div className="print:hidden">
      {spot && (
        <motion.div
          aria-hidden
          className="pointer-events-none fixed z-[44] rounded-md"
          style={{ boxShadow: "0 0 0 2px var(--color-accent), 0 0 0 100vmax color-mix(in srgb, var(--color-inverse) 42%, transparent)" }}
          initial={false}
          animate={spot}
          transition={spring}
        />
      )}
      {ring && (
        <motion.div aria-hidden className="pointer-events-none fixed z-[44] rounded-md" style={{ boxShadow: "inset 0 0 0 2px var(--color-accent)" }} initial={false} animate={ring} transition={spring} />
      )}

      <motion.div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" && !last) onGo(index + 1);
          if (e.key === "ArrowLeft" && index > 0) onGo(index - 1);
        }}
        className={cx(
          "fixed z-[45] flex flex-col bg-surface shadow-popover outline-none",
          phone
            ? "inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-h-[70dvh] rounded-t-xl border-t border-line"
            : "w-[360px] max-w-[calc(100vw-2rem)] rounded-lg border border-line",
        )}
        style={phone ? undefined : { top: 0, left: 0 }}
        initial={false}
        animate={phone ? { y: 0 } : { x: pos.left, y: pos.top }}
        transition={spring}
      >
        <div className="flex flex-col gap-4 overflow-y-auto p-5">
          <div className="flex items-center gap-3">
            {steps.length > 1 ? (
              <div className="flex flex-1 gap-1.5" role="img" aria-label={`Step ${index + 1} of ${steps.length}`}>
                {steps.map((id, i) => (
                  <span key={id} className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                    <motion.span className="block h-full origin-left rounded-full bg-accent" initial={false} animate={{ scaleX: i <= index ? 1 : 0 }} transition={reduce ? { duration: 0 } : { duration: 0.25, ease: "easeOut" }} />
                  </span>
                ))}
              </div>
            ) : (
              <span className="flex-1" />
            )}
            <button type="button" onClick={() => close(false)} className="-my-2 -mr-2 flex min-h-11 items-center rounded-sm px-2 text-sm text-fg-muted outline-none hover:text-fg focus-visible:shadow-focus">
              {steps.length > 1 ? "Skip tour" : "Close"}
            </button>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step.id}
              initial={reduce ? false : { opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: -16 }}
              transition={reduce ? { duration: 0 } : { duration: 0.2, ease: "easeOut" }}
              className="flex flex-col gap-3"
            >
              <div className="hidden justify-center rounded-md bg-subtle py-2 [@media(min-height:700px)]:flex">
                <Illustration kind={step.illustration} className="h-20 w-auto" />
              </div>
              <h2 id={titleId} className="text-xl font-semibold text-fg">
                {step.title}
              </h2>
              <p id={bodyId} className="text-base text-fg-secondary">
                {step.body}
              </p>
            </motion.div>
          </AnimatePresence>

          <div className="flex items-center justify-end gap-2">
            {index > 0 && (
              <Button variant="ghost" size="lg" onPress={() => onGo(index - 1)}>
                Back
              </Button>
            )}
            <Button key={step.id} autoFocus variant="primary" size="lg" onPress={() => (last ? close(true) : onGo(index + 1))}>
              {steps.length === 1 ? "Got it" : last ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
