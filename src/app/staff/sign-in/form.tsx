"use client";

import { useActionState } from "react";
import { Field, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { signIn } from "../actions";

export function SignInForm() {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <Field label="Work email" htmlFor="email">
        <input id="email" name="email" type="email" autoComplete="username" required className="control" />
      </Field>
      <Field label="Password" htmlFor="password">
        <input id="password" name="password" type="password" autoComplete="current-password" required className="control" />
      </Field>
      <SubmitButton className="w-full" size="lg" pendingLabel="Signing in…">
        Continue
      </SubmitButton>
    </form>
  );
}
