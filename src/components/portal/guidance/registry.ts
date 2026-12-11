/**
 * The guidance registry: every chapter of the tour and every contextual hint, in one place.
 * Targets are stable `data-tour` ids placed on the real controls, never CSS selectors. Nothing here
 * knows about arrangements or the draft: it only says what to point at and what to say.
 */

export type TourId =
  | "plan-closure-button"
  | "closure-calendar"
  | "wizard-date-selection"
  | "wizard-call-handling"
  | "wizard-greeting"
  | "wizard-review"
  | "wizard-another"
  | "request-status"
  | "help-and-support";

/** Where the portal has to be for a target to exist. The tour's "plan" stages show a demonstration, never the customer's draft. */
export type Stage = { view: "calendar" | "requests" | "help" } | { view: "plan"; demoStep: 1 | 2 | 3 };

/** What the portal is showing right now (published by the portal so hints can match it). */
export type Scene = { view: "calendar" | "plan" | "requests" | "history" | "help"; planStep: 1 | 2 | 3 | null; demo: boolean };

export type Side = "top" | "bottom" | "left" | "right";

export type Chapter = { id: string; target: TourId; title: string; description: string; stage: Stage; side: Side };

export const CHAPTERS: Chapter[] = [
  { id: "welcome", target: "plan-closure-button", title: "Let's plan your holiday", description: "Start here to tell us when your business will be closed.", stage: { view: "calendar" }, side: "bottom" },
  { id: "calendar", target: "closure-calendar", title: "See your upcoming arrangements", description: "Your planned closures and public holidays appear here.", stage: { view: "calendar" }, side: "top" },
  { id: "dates", target: "wizard-date-selection", title: "Choose when you're closed", description: "Select when you close and when you reopen.", stage: { view: "plan", demoStep: 1 }, side: "top" },
  { id: "calls", target: "wizard-call-handling", title: "Choose what happens to your calls", description: "Tell us what your callers should experience while you're away.", stage: { view: "plan", demoStep: 2 }, side: "top" },
  { id: "greeting", target: "wizard-greeting", title: "Make your greeting personal", description: "Review or customise the message your callers will hear.", stage: { view: "plan", demoStep: 2 }, side: "top" },
  { id: "review", target: "wizard-review", title: "Check your arrangements", description: "Review everything before sending your request to TranTech.", stage: { view: "plan", demoStep: 3 }, side: "top" },
  { id: "another", target: "wizard-another", title: "Need another closure?", description: "Answer Yes to plan another holiday in the same simple steps. Your other arrangements stay saved, and everything is sent together.", stage: { view: "plan", demoStep: 3 }, side: "top" },
  { id: "requests", target: "request-status", title: "Track your request", description: "See whether TranTech has received, confirmed or completed your request.", stage: { view: "requests" }, side: "top" },
  { id: "help", target: "help-and-support", title: "We're here to help", description: "Replay this guide or contact TranTech whenever you need assistance.", stage: { view: "help" }, side: "top" },
];

export type Hint = { id: string; target: TourId; title: string; description: string; side: Side; when: (s: Scene) => boolean };

/** Automatic hints, in priority order. Only the first whose scene matches is shown, one at a time. */
export const HINTS: Hint[] = [
  { id: "start", target: "plan-closure-button", title: "Let's plan your holiday", description: "Start here to tell us when your business will be closed.", side: "bottom", when: (s) => s.view === "calendar" && !s.demo },
  { id: "dates", target: "wizard-date-selection", title: "Choose when you're closed", description: "Tap your first and last day. We've started with your usual holiday dates.", side: "top", when: (s) => s.view === "plan" && s.planStep === 1 && !s.demo },
  { id: "calls", target: "wizard-call-handling", title: "Choose what callers experience", description: "Pick the option that suits you. You can change it any time before sending.", side: "top", when: (s) => s.view === "plan" && s.planStep === 2 && !s.demo },
  { id: "another", target: "wizard-another", title: "Need another closure?", description: "You can plan another holiday now. We'll keep your existing arrangements and guide you through the same steps again.", side: "top", when: (s) => s.view === "plan" && s.planStep === 3 && !s.demo },
  { id: "requests", target: "request-status", title: "Track your request", description: "Each request shows whether TranTech has received, set up and checked it.", side: "top", when: (s) => (s.view === "requests" || s.view === "history") && !s.demo },
];

export function activeHint(scene: Scene, dismissed: ReadonlySet<string>): Hint | null {
  return HINTS.find((h) => !dismissed.has(h.id) && h.when(scene)) ?? null;
}

/** The first element with this id that is actually on screen (the portal has desktop and phone copies of some controls). */
export function findTarget(id: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** Resolves when the target appears (or null after `timeout` ms). Cancelable, so it never leaks across navigation. */
export function waitForTarget(id: string, timeout = 2000, signal?: AbortSignal): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const started = performance.now();
    let raf = 0;
    const tick = () => {
      if (signal?.aborted) return resolve(null);
      const el = findTarget(id);
      if (el) return resolve(el);
      if (performance.now() - started > timeout) return resolve(null);
      raf = window.setTimeout(tick, 60);
    };
    signal?.addEventListener("abort", () => window.clearTimeout(raf));
    tick();
  });
}
