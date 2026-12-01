import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/staff/auth-card";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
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
    return (
      <AuthCard title="Sign in (local development)" description="Supabase Auth is bypassed on this machine only. This mode cannot run on Vercel or against a remote database.">
        {sp.error === "inactive" && <Notice tone="danger" className="mb-4">That account is deactivated.</Notice>}
        <form action={devSignIn} className="space-y-2">
          {staff.map((s) => (
            <label key={s.id} className="choice py-3">
              <input type="radio" name="staffId" value={s.id} defaultChecked={s.role === "admin" && s.isActive} />
              <span>
                <span className="block text-[14px] font-medium text-ink">{s.fullName}</span>
                <span className="block text-[13px] text-muted">
                  {ROLE_LABEL[s.role]}
                  {!s.isActive && " · deactivated"}
                </span>
              </span>
            </label>
          ))}
          <SubmitButton className="mt-4 w-full" size="lg" pendingLabel="Signing in…">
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
        <Link href="/staff/forgot" className="link">
          Forgot your password?
        </Link>
      }
    >
      {(sp.error === "inactive" || sp.error === "no-access") && <Notice tone="danger" className="mb-4">That account doesn&apos;t have staff access. Ask an administrator to add you.</Notice>}
      {sp.error === "sso" && <Notice tone="danger" className="mb-4">Microsoft sign-in didn&apos;t complete. Try again, or use your email and password.</Notice>}
      {sp.error === "rate" && <Notice tone="danger" className="mb-4">Too many attempts. Wait a few minutes and try again.</Notice>}
      {ssoEnabled() && (
        <>
          <form action={signInWithMicrosoft}>
            <SubmitButton variant="secondary" size="lg" className="w-full" pendingLabel="Opening Microsoft…">
              <MicrosoftMark /> Sign in with Microsoft
            </SubmitButton>
          </form>
          <div className="my-5 flex items-center gap-3 text-[12px] text-subtle">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>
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
