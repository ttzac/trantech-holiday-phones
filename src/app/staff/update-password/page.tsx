"use client";

import { useActionState } from "react";
import { AuthCard } from "@/components/staff/auth-card";
import { Field, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { updatePassword } from "../actions";

export default function UpdatePasswordPage() {
  const [state, action] = useActionState(updatePassword, undefined);
  return (
    <AuthCard title="Choose a password" description="At least 12 characters. A passphrase of a few unrelated words works well.">
      <form action={action} className="space-y-4">
        {state?.error && <Notice tone="danger">{state.error}</Notice>}
        <Field label="New password" htmlFor="password">
          <input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required className="control" />
        </Field>
        <Field label="Confirm password" htmlFor="confirm">
          <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required className="control" />
        </Field>
        <SubmitButton className="w-full" size="lg" pendingLabel="Saving…">
          Save password
        </SubmitButton>
      </form>
    </AuthCard>
  );
}
