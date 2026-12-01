"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AuthCard } from "@/components/staff/auth-card";
import { Field, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { requestPasswordReset } from "../actions";

export default function ForgotPage() {
  const [state, action] = useActionState(requestPasswordReset, undefined);
  return (
    <AuthCard
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      footer={
        <Link href="/staff/sign-in" className="link">
          Back to sign in
        </Link>
      }
    >
      {state?.message ? (
        <Notice tone="success">{state.message}</Notice>
      ) : (
        <form action={action} className="space-y-4">
          {state?.error && <Notice tone="danger">{state.error}</Notice>}
          <Field label="Work email" htmlFor="email">
            <input id="email" name="email" type="email" autoComplete="username" required className="control" />
          </Field>
          <SubmitButton className="w-full" size="lg" pendingLabel="Sending…">
            Send reset link
          </SubmitButton>
        </form>
      )}
    </AuthCard>
  );
}
