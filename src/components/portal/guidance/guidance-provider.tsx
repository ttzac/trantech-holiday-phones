"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { ContextualHint } from "./contextual-hint";
import { readDismissed, savePreference, writeDismissed } from "./guidance-preferences";
import { activeHint, HINTS, type Hint, type Scene, type Stage } from "./registry";

// The tour (and its spotlight library) only loads when someone starts it.
const InteractiveTour = dynamic(() => import("./interactive-tour").then((m) => m.InteractiveTour), { ssr: false });

/** The portal tells the guide how to show a stage for the tour and how to put things back. */
export type StageController = { enter: (stage: Stage) => void; restore: () => void };

type Guidance = {
  enabled: boolean;
  /** Saves the choice. Resolves false (and keeps the old value) when it couldn't be saved. */
  setEnabled: (on: boolean) => Promise<boolean>;
  tourActive: boolean;
  /** Starts the interactive guide from the beginning, whatever the saved preference is. It never changes the preference. */
  startTour: () => void;
  publishScene: (scene: Scene) => void;
  registerStage: (controller: StageController) => () => void;
};

const Ctx = createContext<Guidance | null>(null);

export function useGuidance(): Guidance {
  const g = useContext(Ctx);
  if (!g) throw new Error("useGuidance must be used inside <GuidanceProvider>");
  return g;
}

/**
 * The one guidance controller. It owns: the saved preference, which hint (if any) is showing, and
 * whether the tour is running, and it makes sure at most one guidance surface is on screen. It never
 * reads or writes arrangement data.
 */
export function GuidanceProvider({ initialEnabled, children }: { initialEnabled: boolean; children: ReactNode }) {
  const [enabled, setEnabledState] = useState(initialEnabled);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [ready, setReady] = useState(false);
  const [scene, setScene] = useState<Scene>({ view: "calendar", planStep: null, demo: false });
  const [tourActive, setTourActive] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const stage = useRef<StageController | null>(null);
  const [stageCtl, setStageCtl] = useState<StageController | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  // Dismissals live in sessionStorage; read after mount so server and first client render agree (no flash).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only on the client; reading after mount avoids a hydration mismatch
    setDismissed(readDismissed());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const dismiss = useCallback((id: string) => {
    setDismissed((prev) => {
      const next = new Set(prev).add(id);
      writeDismissed(next);
      return next;
    });
  }, []);

  const setEnabled = useCallback(async (on: boolean) => {
    const before = enabled;
    setEnabledState(on);
    const ok = await savePreference(on);
    if (!ok) setEnabledState(before);
    return ok;
  }, [enabled]);

  const startTour = useCallback(() => {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTourActive(true);
  }, []);
  const registerStage = useCallback((c: StageController) => {
    stage.current = c;
    setStageCtl(c);
    return () => {
      if (stage.current === c) {
        stage.current = null;
        setStageCtl(null);
      }
    };
  }, []);

  /** The tour is over: put the portal back, and quiet this visit's hints (the saved preference is untouched). */
  const endTour = useCallback((opts: { hide: boolean }) => {
    setTourActive(false);
    stage.current?.restore();
    // Put keyboard focus back where the customer was (after the portal has restored its view).
    const back = returnFocus.current;
    returnFocus.current = null;
    if (back) window.setTimeout(() => (back.isConnected ? back : document.getElementById("portal-main"))?.focus(), 80);
    setDismissed((prev) => {
      const next = new Set(prev);
      for (const h of HINTS) next.add(h.id);
      writeDismissed(next);
      return next;
    });
    if (opts.hide) {
      void setEnabled(false).then((ok) => setNotice(ok ? "Hints hidden. You can turn them back on in Help & support." : "We couldn't save that. Try again from Help & support."));
    }
  }, [setEnabled]);

  const hint: Hint | null = ready && enabled && !tourActive ? activeHint(scene, dismissed) : null;

  const value = useMemo<Guidance>(() => ({ enabled, setEnabled, tourActive, startTour, publishScene: setScene, registerStage }), [enabled, setEnabled, tourActive, startTour, registerStage]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {hint && (
        <ContextualHint
          key={hint.id}
          hint={hint}
          onDismiss={() => dismiss(hint.id)}
          onTour={() => {
            dismiss(hint.id);
            startTour();
          }}
          onHide={() => {
            dismiss(hint.id);
            void setEnabled(false).then((ok) => setNotice(ok ? "Hints hidden. You can turn them back on in Help & support." : "We couldn't save that. Try again from Help & support."));
          }}
        />
      )}
      {tourActive && stageCtl && <InteractiveTour stage={stageCtl} onEnd={endTour} />}
      <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 lg:bottom-6">
        {notice && (
          <div className="pointer-events-auto flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-lg bg-inverse py-2 pl-4 pr-2 text-sm text-fg-inverse shadow-popover">
            <Check size={16} aria-hidden />
            <span>{notice}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)} className="inline-flex size-9 items-center justify-center rounded-md opacity-80 outline-none hover:opacity-100 focus-visible:shadow-focus">
              <X size={14} aria-hidden />
            </button>
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
