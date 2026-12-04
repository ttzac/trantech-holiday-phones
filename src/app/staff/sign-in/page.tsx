import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/staff/auth-card";
import { Alert } from "@/components/ui/alert";
import { Divider } from "@/components/ui/divider";
import { LinkButton } from "@/components/ui/link-button";
import { Radio, RadioGroup } from "@/components/ui/radio";
import { SubmitButton } from "@/components/ui/submit-button";
import { getStaffState } from "@/lib/auth/staff";
import { ssoEnabled } from "@/lib/auth/sso";
import { sql } from "@/lib/db";
import { localDevAuthEnabled, supabaseConfigured } from "@/lib/env";
import { ROLE_LABEL } from "@/lib/labels";
import { devSignIn, signInWithMicrosoft } from "../actions";
import { SignInForm } from "./form";

export const metadata: Metadata = { title: "Staff sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/staff/sign-in">) {
  const sp = await searchParams;
  const state = await getStaffState();
  if (state.status === "ok") redirect("/app");
  if (state.status === "needs_mfa") redirect("/staff/mfa");

  if (localDevAuthEnabled()) {
    const staff = await sql()<{ id: string; fullName: string; role: string; isActive: boolean }[]>`
      select id, full_name, role, is_active from app.staff_profiles order by is_active desc, role, full_name`;
    const defaultStaff = staff.find((s) => s.role === "admin" && s.isActive)?.id;
    return (
      <AuthCard title="Sign in (local development)" description="Supabase Auth is bypassed on this machine only. This mode cannot run on Vercel or against a remote database.">
        {sp.error === "inactive" && <Alert tone="error" title="That account is deactivated." className="mb-4" />}
        <form action={devSignIn} className="flex flex-col gap-4">
          <RadioGroup aria-label="Staff member" name="staffId" defaultValue={defaultStaff}>
            {staff.map((s) => (
              <Radio key={s.id} value={s.id} className="items-start rounded-md border border-line p-3 data-selected:border-accent data-selected:bg-accent-soft">
                <span>
                  <span className="block text-base font-medium text-fg">{s.fullName}</span>
                  <span className="block text-sm text-fg-secondary">
                    {ROLE_LABEL[s.role]}
                    {!s.isActive && " · deactivated"}
                  </span>
                </span>
              </Radio>
            ))}
          </RadioGroup>
          <SubmitButton className="w-full" size="lg" pendingLabel="Signing in…">
            Sign in
          </SubmitButton>
        </form>
      </AuthCard>
    );
  }

  if (!supabaseConfigured()) {
    return (
      <AuthCard title="Staff sign in is not configured" description="Set the Supabase environment variables to enable staff accounts. See docs/deployment.md.">
        <span />
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Staff sign in"
      description="TranTech staff only. You'll confirm with your authenticator app next."
      footer={
        <LinkButton href="/staff/forgot" tone="gray">
          Forgot your password?
        </LinkButton>
      }
    >
      {(sp.error === "inactive" || sp.error === "no-access") && <Alert tone="error" title="That account doesn't have staff access. Ask an administrator to add you." className="mb-4" />}
      {sp.error === "sso" && <Alert tone="error" title="Microsoft sign-in didn't complete. Try again, or use your email and password." className="mb-4" />}
      {sp.error === "rate" && <Alert tone="error" title="Too many attempts. Wait a few minutes and try again." className="mb-4" />}
      {ssoEnabled() && (
        <>
          <form action={signInWithMicrosoft}>
            <SubmitButton variant="secondary" size="lg" className="w-full" pendingLabel="Opening Microsoft…" leadingIcon={<MicrosoftMark />}>
              Sign in with Microsoft
            </SubmitButton>
          </form>
          <Divider label="or" className="my-5" />
        </>
      )}
      <SignInForm />
    </AuthCard>
  );
}

/** The four-square Microsoft mark, drawn inline in its published colours. */
function MicrosoftMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}
