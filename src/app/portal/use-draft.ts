"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Draft } from "@/lib/portal/schema";

export type SaveState = "idle" | "saving" | "saved" | "error" | "offline" | "conflict";
export type DraftConflict = { version: number; draft: Draft };

/**
 * The client's working draft and its autosave, shared by the calendar workspace and the guided
 * editor so both always see the same schedule. Autosave never submits: only `/api/portal/submit`
 * (an explicit press of "Send") does. Optimistic concurrency (`baseVersion`) stops a stale tab
 * overwriting newer changes.
 */
export function usePortalDraft(initialDraft: Draft, initialVersion: number) {
  const router = useRouter();
  const [draft, setDraftState] = useState<Draft>(initialDraft);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [conflict, setConflict] = useState<DraftConflict | null>(null);

  const versionRef = useRef(initialVersion);
  const dirtyRef = useRef(false);
  const inFlightRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef(draft);

  async function save(): Promise<void> {
    if (inFlightRef.current) {
      dirtyRef.current = true;
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSaveState("offline");
      return;
    }
    inFlightRef.current = true;
    dirtyRef.current = false;
    setSaveState("saving");
    try {
      const res = await fetch("/api/portal/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft: draftRef.current, baseVersion: versionRef.current }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && body.reason === "conflict") {
        setConflict({ version: body.version, draft: body.draft });
        setSaveState("conflict");
      } else if (res.status === 401) {
        setSaveState("error");
        router.refresh();
      } else if (!res.ok) {
        setSaveState("error");
      } else {
        versionRef.current = body.version;
        setSaveState("saved");
      }
    } catch {
      setSaveState(navigator.onLine ? "error" : "offline");
    } finally {
      inFlightRef.current = false;
      if (dirtyRef.current) void save();
    }
  }

  /** Every client change goes through here: updates the draft and schedules an autosave. */
  function setDraft(update: (d: Draft) => Draft) {
    setDraftState((prev) => {
      const next = update(prev);
      draftRef.current = next;
      return next;
    });
    if (conflict) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void save();
    }, 700);
    setSaveState((s) => (s === "saved" || s === "idle" ? "idle" : s));
  }

  /** Replaces the draft without scheduling a save (values derived from the client's own answers, saved with their next change). */
  function setDraftSilent(update: (d: Draft) => Draft) {
    setDraftState((d) => {
      const next = update(d);
      draftRef.current = next;
      return next;
    });
  }

  function cancelPendingSave() {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  function loadLatest() {
    if (!conflict) return;
    versionRef.current = conflict.version;
    draftRef.current = conflict.draft;
    setDraftState(conflict.draft);
    setConflict(null);
    setSaveState("saved");
  }

  const onOnline = useEffectEvent(() => {
    if (saveState === "offline" || saveState === "error") void save();
  });
  const onBeforeUnload = useEffectEvent((e: BeforeUnloadEvent) => {
    // Warn only when answers might not be saved yet.
    if (inFlightRef.current || timerRef.current || saveState === "error" || saveState === "offline") e.preventDefault();
  });
  useEffect(() => {
    const online = () => onOnline();
    const beforeUnload = (e: BeforeUnloadEvent) => onBeforeUnload(e);
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);

  // Retry failed saves with a gentle backoff.
  const retrySave = useEffectEvent(() => void save());
  useEffect(() => {
    if (saveState !== "error") return;
    const t = setTimeout(() => retrySave(), 5000);
    return () => clearTimeout(t);
  }, [saveState]);

  return { draft, setDraft, setDraftSilent, draftRef, versionRef, saveState, setSaveState, conflict, cancelPendingSave, loadLatest };
}

export type PortalDraftSync = ReturnType<typeof usePortalDraft>;
