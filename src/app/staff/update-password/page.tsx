"use client";

import { Lock, ShieldCheck } from "lucide-react";
import { useActionState } from "react";
import { AuthCard } from "@/components/staff/auth-card";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { updatePassword } from "../actions";

export default function UpdatePasswordPage() {
  const [state, action] = useActionState(updatePassword, undefined);
  return (
    <AuthCard title="Choose a password" description="At least 12 characters. A passphrase of a few unrelated words works well.">
      <form action={action} className="flex flex-col gap-6">
        {state?.error && <Alert tone="error" title={state.error} />}
        <Input icon={<Lock aria-hidden />} label="New password" name="password" type="password" autoComplete="new-password" minLength={12} isRequired />
        <Input icon={<ShieldCheck aria-hidden />} label="Confirm password" name="confirm" type="password" autoComplete="new-password" minLength={12} isRequired />
        <SubmitButton className="w-full" size="lg" pendingLabel="Saving…">
          Save password
        </SubmitButton>
      </form>
    </AuthCard>
  );
}
