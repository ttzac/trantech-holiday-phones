/**
 * The portal's motion language: quiet, fluid, precise. Every animation uses these tokens so the
 * whole experience moves the same way. Durations are in seconds (what `motion` expects); the
 * millisecond values are the design spec. Reduced motion is applied once, by <MotionConfig
 * reducedMotion="user"> in the portal root: movement collapses to a plain fade and nothing is lost.
 */
export const MOTION_MS = { micro: 140, selection: 180, content: 240, layout: 280, spotlight: 320, success: 450 } as const;

const s = (ms: number) => ms / 1000;

export const duration = {
  micro: s(MOTION_MS.micro),
  selection: s(MOTION_MS.selection),
  content: s(MOTION_MS.content),
  layout: s(MOTION_MS.layout),
  spotlight: s(MOTION_MS.spotlight),
  success: s(MOTION_MS.success),
} as const;

/** One easing for everything that eases out. */
export const easeOut = [0.22, 1, 0.36, 1] as const;

/** Settles quickly with no visible bounce. Used for popovers and the selection indicator. */
export const spring = { type: "spring", stiffness: 520, damping: 40, mass: 0.8 } as const;

export const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: duration.micro } } as const;

/** A step slides a short way in the direction of travel while fading. Interruptible and never blocks input. */
export const stepVariants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 24 }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: dir * -24 }),
} as const;
export const stepTransition = { duration: duration.content, ease: easeOut } as const;

/** Content that appears because of a choice (e.g. a forwarding number): grows in place. */
export const reveal = {
  initial: { opacity: 0, height: 0 },
  animate: { opacity: 1, height: "auto" },
  exit: { opacity: 0, height: 0 },
  transition: { duration: duration.content, ease: easeOut },
} as const;

/** A closure summary joining or leaving the review: grows in and collapses out without moving what's around it more than it must. */
export const listItem = {
  initial: { opacity: 0, height: 0 },
  animate: { opacity: 1, height: "auto" },
  exit: { opacity: 0, height: 0 },
  transition: { duration: duration.layout, ease: easeOut },
} as const;
