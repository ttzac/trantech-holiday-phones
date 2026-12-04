"use client";

import { Mail } from "lucide-react";
import { useActionState } from "react";
import { AuthCard } from "@/components/staff/auth-card";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { SubmitButton } from "@/components/ui/submit-button";
import { requestPasswordReset } from "../actions";

export default function ForgotPage() {
  const [state, action] = useActionState(requestPasswordReset, undefined);
  return (
    <AuthCard
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      footer={
        <LinkButton href="/staff/sign-in" tone="gray">
          Back to sign in
        </LinkButton>
      }
    >
      {state?.message ? (
        <Alert tone="success" title={state.message} />
      ) : (
        <form action={action} className="flex flex-col gap-6">
          {state?.error && <Alert tone="error" title={state.error} />}
          <Input icon={<Mail aria-hidden />} label="Work email" name="email" type="email" autoComplete="username" isRequired />
          <SubmitButton className="w-full" size="lg" pendingLabel="Sending…">
            Send reset link
          </SubmitButton>
        </form>
      )}
    </AuthCard>
  );
}
