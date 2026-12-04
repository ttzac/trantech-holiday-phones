"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { Form } from "react-aria-components";
import { Alert } from "@/components/ui/alert";
import { FormPendingContext } from "@/components/ui/submit-button";
import type { FormState } from "@/lib/forms";

/**
 * Form wired to a server action. Fields validate in the browser first (required, type, length),
 * then the server re-validates and any per-field messages it returns appear under the matching
 * control (matched on `name`). Anything else shows as an alert below the fields.
 */
export function ActionForm({ action, children, className, resetOnSuccess, confirm }: { action: (s: FormState, f: FormData) => Promise<FormState>; children: ReactNode; className?: string; resetOnSuccess?: boolean; confirm?: string }) {
  const [state, formAction, isPending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <Form
      ref={ref}
      validationErrors={state?.fieldErrors}
      className={className}
      onSubmit={(e) => {
        // Submit by hand: a form `action` makes React reset every field after the server replies,
        // which would throw away what the person typed and hide the error beside it.
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <FormPendingContext.Provider value={isPending}>{children}</FormPendingContext.Provider>
      {(state?.error || state?.message) && (
        <Alert size="sm" tone={state.error ? "error" : "success"} title={state.error ?? state.message} className="mt-3" />
      )}
    </Form>
  );
}
