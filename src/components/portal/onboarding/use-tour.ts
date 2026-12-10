"use client";

import { useCallback, useRef, useState } from "react";
import { MAIN_TOUR, TOUR_VERSION, type StepId } from "./steps";

export type SavedTour = { version: number; status: "in_progress" | "completed" | "dismissed"; step: number; lastCompletedStep: number } | null;
type Active = { steps: StepId[]; index: number; /** The first tour is remembered; a single help topic is not. */ remember: boolean };

/** Start guidance from Help. An interrupted tour can be resumed without covering the calendar on entry. */
export function useTour(saved: SavedTour) {
  const [active, setActive] = useState<Active | null>(null);
  const resumeAt = useRef(saved?.status === "in_progress" && saved.step >= 0 && saved.step < MAIN_TOUR.length ? saved.step : 0);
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

  const startMain = useCallback(() => {
    const index = resumeAt.current;
    resumeAt.current = 0;
    setActive({ steps: MAIN_TOUR, index, remember: true });
    persist("in_progress", index);
  }, [persist]);
  const showTopic = useCallback((step: StepId) => setActive({ steps: [step], index: 0, remember: false }), []);

  const go = useCallback((index: number) => {
    if (!active) return;
    const next = Math.max(0, Math.min(index, active.steps.length - 1));
    if (active.index === next) return;
    setActive({ ...active, index: next });
    if (active.remember) persist("in_progress", next);
  }, [active, persist]);

  const close = useCallback((finished: boolean) => {
    if (active?.remember) persist(finished ? "completed" : "dismissed", active.index);
    setActive(null);
  }, [active, persist]);

  return { active, startMain, showTopic, go, close };
}


