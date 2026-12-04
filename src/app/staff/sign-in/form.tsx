"use client";

import { useActionState } from "react";
import { Lock, Mail } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { signIn } from "../actions";

export function SignInForm() {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <form action={action} className="flex flex-col gap-6">
      {state?.error && <Alert tone="error" title={state.error} />}
      <Input icon={<Mail aria-hidden />} label="Work email" name="email" type="email" autoComplete="username" isRequired />
      <Input icon={<Lock aria-hidden />} label="Password" name="password" type="password" autoComplete="current-password" isRequired />
      <SubmitButton className="w-full" size="lg" pendingLabel="Signing in…">
        Continue
      </SubmitButton>
    </form>
  );
}
