"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import type { FormState } from "@/lib/forms";
import { useToast } from "./shared";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

/**
 * Runs a server action from a button or menu. One at a time (a second press while one is in flight is
 * ignored), the result is shown as a toast, and the page re-renders with the new server state.
 */
export function useRunAction() {
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const toast = useToast();
  const run = useCallback(
    (id: string, action: Action, fields: Record<string, string>, opts: { success?: string } = {}) =>
      new Promise<FormState>((resolve) => {
        if (inFlight.current) return resolve({ error: "Another change is still being saved." });
        inFlight.current = true;
        setBusyId(id);
        start(async () => {
          const fd = new FormData();
          for (const [k, v] of Object.entries(fields)) fd.set(k, v);
          let res: FormState;
          try {
            res = await action(undefined, fd);
          } catch {
            res = { error: "Something went wrong and nothing was changed. Try again." };
          }
          if (res?.error) toast.show("error", res.error);
          else if (res?.message ?? opts.success) toast.show("success", (res?.message ?? opts.success)!);
          inFlight.current = false;
          setBusyId(null);
          resolve(res);
        });
      }),
    [toast],
  );
  return { run, pending: pending || busyId !== null, busyId };
}
