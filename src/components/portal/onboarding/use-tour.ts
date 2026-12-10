"use client";

import { useCallback, useRef, useState } from "react";
import { MAIN_TOUR, TOUR_VERSION, type StepId } from "./steps";

export type SavedTour = { version: number; status: "in_progress" | "completed" | "dismissed"; step: number; lastCompletedStep: number } | null;
type Active = { steps: StepId[]; index: number; /** The first tour is remembered; a single help topic is not. */ remember: boolean };

/**
 * Where the guided tour is and what it remembers. The saved state is only about the tour (never arrangement data) and is sent
 * to the server in the background: a failed save never blocks or interrupts the customer.
 *
 * - Nothing saved and the customer has nothing yet: offer the welcome.
 * - Left partway last time: carry on from that step.
 * - Finished or skipped: never shown on its own again. They can replay it from Help.
 */
export function useTour({ saved, eligible }: { saved: SavedTour; eligible: boolean }) {
  const [welcome, setWelcome] = useState(() => eligible && saved === null);
  const [active, setActive] = useState<Active | null>(() => (saved?.status === "in_progress" && saved.step > 0 && saved.step < MAIN_TOUR.length ? { steps: MAIN_TOUR, index: saved.step, remember: true } : null));
  const lastDone = useRef(saved?.lastCompletedStep ?? -1);

  const persist = useCallback((status: "in_progress" | "completed" | "dismissed", step: number) => {
    if (status === "completed") lastDone.current = MAIN_TOUR.length - 1;
    else lastDone.current = Math.max(lastDone.current, step - 1);
    void fetch("/api/portal/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: TOUR_VERSION, status, step: Math.min(step, 20), lastCompletedStep: lastDone.current }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const skipWelcome = useCallback(() => {
    setWelcome(false);
    persist("dismissed", 0);
  }, [persist]);
  const startMain = useCallback(() => {
    setWelcome(false);
    setActive({ steps: MAIN_TOUR, index: 0, remember: true });
    persist("in_progress", 0);
  }, [persist]);
  const showTopic = useCallback((step: StepId) => setActive({ steps: [step], index: 0, remember: false }), []);

  const go = useCallback(
    (index: number) =>
      setActive((a) => {
        if (!a) return a;
        const next = Math.max(0, Math.min(index, a.steps.length - 1));
        if (a.remember && next !== a.index) persist("in_progress", next);
        return { ...a, index: next };
      }),
    [persist],
  );
  const close = useCallback(
    (finished: boolean) =>
      setActive((a) => {
        if (a?.remember) persist(finished ? "completed" : "dismissed", a.index);
        return null;
      }),
    [persist],
  );

  return { welcome, active, skipWelcome, startMain, showTopic, go, close };
}
