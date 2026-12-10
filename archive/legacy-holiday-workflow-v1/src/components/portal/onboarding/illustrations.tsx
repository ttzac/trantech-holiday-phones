"use client";

import { motion, useReducedMotion } from "motion/react";
import type { IllustrationKind } from "./steps";

/**
 * One small family of line illustrations (same stroke, same corner radius, accent for the thing that matters).
 * Each animates only what it explains: a range being picked, a call ringing, a greeting playing, a tick.
 * With reduced motion they show their finished state and do not move.
 */
export function Illustration({ kind, className }: { kind: IllustrationKind; className?: string }) {
  const reduce = useReducedMotion() ?? false;
  const common = { viewBox: "0 0 160 96", fill: "none", "aria-hidden": true, className } as const;
  const loop = (delay = 0) => (reduce ? { duration: 0 } : { duration: 2.4, delay, repeat: Infinity, repeatDelay: 1.2, ease: [0.32, 0.72, 0, 1] as [number, number, number, number] });

  if (kind === "calendar") {
    return (
      <svg {...common}>
        <rect x="24" y="10" width="112" height="76" rx="12" className="fill-surface stroke-line-strong" strokeWidth="1.5" />
        <path d="M24 30h112" className="stroke-line" strokeWidth="1.5" />
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3, 4, 5].map((c) => <circle key={`${r}${c}`} cx={42 + c * 15.2} cy={44 + r * 14} r="2" className="fill-line-strong" />),
        )}
        {/* the range being picked */}
        <motion.rect x="56.4" y="38" height="12" rx="6" className="fill-accent-soft stroke-accent" strokeWidth="1.5" initial={{ width: reduce ? 46 : 12 }} animate={{ width: [12, 46, 46, 12] }} transition={{ ...loop(), times: [0, 0.4, 0.85, 1] }} />
        <motion.circle cy="44" r="4" className="fill-accent" initial={{ cx: reduce ? 102 : 62 }} animate={{ cx: [62, 102, 102, 62] }} transition={{ ...loop(), times: [0, 0.4, 0.85, 1] }} />
      </svg>
    );
  }
  if (kind === "calls") {
    return (
      <svg {...common}>
        <rect x="58" y="10" width="44" height="76" rx="10" className="fill-surface stroke-line-strong" strokeWidth="1.5" />
        <path d="M72 18h16" className="stroke-line-strong" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="80" cy="52" r="9" className="fill-accent" />
        <path d="M76.5 55.5c2.5 2.5 5 3 6.5 1.5l1-1-2.6-2-1 .8c-1-.4-2.2-1.6-2.6-2.6l.8-1-2-2.6-1 1c-1.4 1.500-.9 4 .9 5.900Z" className="fill-fg-inverse" />
        {[0, 1].map((i) => (
          <motion.circle key={i} cx="80" cy="52" r="9" className="stroke-accent" strokeWidth="1.5" initial={{ opacity: reduce ? 0 : 0.7, scale: 1 }} animate={reduce ? undefined : { opacity: [0.7, 0], scale: [1, 2.6] }} transition={reduce ? { duration: 0 } : { duration: 1.8, delay: i * 0.9, repeat: Infinity, ease: "easeOut" }} style={{ transformOrigin: "80px 52px" }} />
        ))}
      </svg>
    );
  }
  if (kind === "greeting") {
    return (
      <svg {...common}>
        <path d="M34 16h92a10 10 0 0 1 10 10v28a10 10 0 0 1-10 10H78l-18 16V64h-26a10 10 0 0 1-10-10V26a10 10 0 0 1 10-10Z" className="fill-surface stroke-line-strong" strokeWidth="1.5" strokeLinejoin="round" />
        {[0, 1, 2, 3, 4].map((i) => (
          <motion.rect key={i} x={56 + i * 11} y="28" width="5" height="24" rx="2.5" className="fill-accent" style={{ transformOrigin: `${58.5 + i * 11}px 40px` }} initial={{ scaleY: reduce ? 0.6 : 0.3 }} animate={reduce ? undefined : { scaleY: [0.3, 1, 0.45, 0.85, 0.3] }} transition={reduce ? { duration: 0 } : { duration: 1.6, delay: i * 0.12, repeat: Infinity, ease: "easeInOut" }} />
        ))}
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="80" cy="48" r="30" className="fill-success-soft stroke-success-border" strokeWidth="1.5" />
      <motion.path d="m66 49 10 10 19-21" className="stroke-success" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: reduce ? 1 : 0 }} animate={{ pathLength: 1 }} transition={reduce ? { duration: 0 } : { duration: 0.5, delay: 0.15, ease: "easeOut" }} />
    </svg>
  );
}
