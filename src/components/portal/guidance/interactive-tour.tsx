"use client";

import { driver, type Driver } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour.css";
import { useEffect, useRef } from "react";
import { MOTION_MS } from "@/lib/motion";
import { CHAPTERS, waitForTarget } from "./registry";
import type { StageController } from "./guidance-provider";

/**
 * The guided tour. A thin adapter between the registry's chapters and the spotlight library
 * (driver.js): it asks the portal to show the right stage (a demonstration for the arrangement
 * steps), waits for the target, then moves the spotlight there. Missing targets are skipped. It owns
 * no arrangement state, so it cannot change a draft or send anything.
 */
export function InteractiveTour({ stage, onEnd }: { stage: StageController; onEnd: (opts: { hide: boolean }) => void }) {
  const onEndRef = useRef(onEnd);
  const stageRef = useRef(stage);
  useEffect(() => {
    onEndRef.current = onEnd;
    stageRef.current = stage;
  });

  useEffect(() => {
    const ac = new AbortController();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let ended = false;
    let drv: Driver | null = null;
    const last = CHAPTERS.length - 1;

    const end = (hide: boolean) => {
      if (ended) return;
      ended = true;
      ac.abort();
      drv?.destroy();
      onEndRef.current({ hide });
    };

    async function go(index: number, dir: 1 | -1): Promise<void> {
      if (ended || !drv) return;
      if (index > last) return end(false);
      if (index < 0) return go(0, 1);
      const chapter = CHAPTERS[index];
      stageRef.current.enter(chapter.stage);
      const el = await waitForTarget(chapter.target, 2500, ac.signal);
      if (ended || ac.signal.aborted) return;
      if (!el) return go(index + dir, dir); // gracefully skip a target that isn't available
      drv.highlight({
        element: el,
        popover: {
          title: chapter.title,
          description: chapter.description,
          side: chapter.side,
          align: "center",
          showButtons: index === 0 ? ["next", "close"] : ["previous", "next", "close"],
          nextBtnText: index === last ? "Done" : "Next",
          prevBtnText: "Back",
          closeBtnLabel: "Close guide",
          popoverClass: "tt-tour",
          onNextClick: () => void go(index + 1, 1),
          onPrevClick: () => void go(index - 1, -1),
          onCloseClick: () => end(false),
          onPopoverRender: (pop) => {
            const progress = document.createElement("div");
            progress.className = "tt-tour-progress";
            progress.setAttribute("role", "img");
            progress.setAttribute("aria-label", `Step ${index + 1} of ${CHAPTERS.length}`);
            CHAPTERS.forEach((_, i) => {
              const dot = document.createElement("span");
              if (i === index) dot.dataset.active = "true";
              progress.append(dot);
            });
            const count = document.createElement("span");
            count.className = "tt-tour-count";
            count.textContent = `${index + 1} of ${CHAPTERS.length}`;
            progress.append(count);
            pop.footer.prepend(progress);
            const hide = document.createElement("button");
            hide.type = "button";
            hide.className = "tt-tour-hide";
            hide.textContent = "Hide these hints";
            hide.addEventListener("click", () => end(true));
            pop.wrapper.append(hide);
          },
        },
      });
    }

    drv = driver({
      animate: !reduced,
      smoothScroll: !reduced,
      duration: MOTION_MS.spotlight,
      overlayOpacity: 0.55,
      stagePadding: 8,
      stageRadius: 12,
      allowClose: true,
      overlayClickBehavior: "none",
      showProgress: false,
      onDestroyStarted: () => end(false),
    });
    void go(0, 1);

    return () => {
      ended = true;
      ac.abort();
      drv?.destroy();
    };
  }, []);

  return null;
}
