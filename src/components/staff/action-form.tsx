"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { cx } from "@/components/ui";

type State = { ok?: boolean; error?: string; message?: string } | undefined;

/** Form wired to a server action that reports success or a readable error inline. */
export function ActionForm({ action, children, className, resetOnSuccess, confirm }: { action: (s: State, f: FormData) => Promise<State>; children: ReactNode; className?: string; resetOnSuccess?: boolean; confirm?: string }) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      {(state?.error || state?.message) && (
        <p role={state.error ? "alert" : "status"} className={cx("mt-2 text-[13px]", state.error ? "font-medium text-danger" : "text-success")}>
          {state.error ?? state.message}
        </p>
      )}
    </form>
  );
}
