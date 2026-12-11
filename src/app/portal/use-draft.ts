"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Draft } from "@/lib/portal/schema";
import { DraftSyncEngine, type DraftConflict, type SaveState } from "./draft-sync";

export type { DraftConflict, SaveState };

/**
 * The client's working draft and its autosave, shared by the calendar workspace and the guided
 * editor so both always see the same schedule. Autosave never submits: only `/api/portal/submit`
 * (an explicit press of "Send") does. Optimistic concurrency (`baseVersion`) stops a stale tab
 * overwriting newer changes. The save logic lives in `DraftSyncEngine` (see draft-sync.ts).
 *
 * Additive API: `conflict.mine` is the unsaved local copy and `keepMine()` overwrites the server's
 * copy with it (explicit choice); `loadLatest()` takes the server's copy. Assigning
 * `versionRef.current` (after a submit) also lets paused saving resume.
 */
export function usePortalDraft(initialDraft: Draft, initialVersion: number, endpoint = "/api/portal/draft") {
  const router = useRouter();
  const [draft, setDraftState] = useState<Draft>(initialDraft);
  const [saveState, setSaveStateRaw] = useState<SaveState>("idle");
  const [conflict, setConflict] = useState<DraftConflict | null>(null);

  const [engine] = useState(
    () =>
      new DraftSyncEngine(initialDraft, initialVersion, {
        endpoint,
        isOnline: () => typeof navigator === "undefined" || navigator.onLine,
        onSaveState: setSaveStateRaw,
        onConflict: setConflict,
        onDraft: setDraftState,
        onUnauthorized: () => router.refresh(),
      }),
  );

  useEffect(() => {
    const online = () => engine.retryNow();
    const beforeUnload = (e: BeforeUnloadEvent) => {
      // Warn only when answers might not be saved yet.
      if (engine.hasUnsavedWork()) e.preventDefault();
    };
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("beforeunload", beforeUnload);
      engine.dispose();
    };
  }, [engine]);

  return {
    draft,
    setDraft: (update: (d: Draft) => Draft) => engine.edit(update),
    setDraftSilent: engineSilent(engine),
    draftRef: engine.draftRef,
    versionRef: engine.versionRef,
    saveState,
    /** Lets a caller reflect an outcome it knows about (e.g. "saved" after publishing). */
    setSaveState: setSaveStateRaw,
    conflict,
    cancelPendingSave: () => engine.cancelPendingSave(),
    /** Tries a failed or offline save again now. */
    retrySave: () => engine.retryNow(),
    loadLatest: () => engine.loadLatest(),
    keepMine: () => engine.keepMine(),
  };
}

// Stable identity: callers list it in effect dependencies.
const silent = new WeakMap<DraftSyncEngine, (u: (d: Draft) => Draft) => void>();
function engineSilent(e: DraftSyncEngine) {
  let f = silent.get(e);
  if (!f) {
    f = (u) => e.editSilent(u);
    silent.set(e, f);
  }
  return f;
}

export type PortalDraftSync = ReturnType<typeof usePortalDraft>;
