import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/staff/auth-card";
import { getStaffState } from "@/lib/auth/staff";
import { signOut } from "../actions";
import { EnrollForm, VerifyForm } from "./forms";

export const metadata: Metadata = { title: "Two-step verification" };

export default async function MfaPage() {
  const state = await getStaffState();
  if (state.status === "signed_out") redirect("/staff/sign-in");
  if (state.status === "ok") redirect("/app");
  if (state.status === "not_staff") redirect("/staff/sign-in?error=inactive");

  const footer = (
    <form action={signOut}>
      <button type="submit" className="link">
        Sign out
      </button>
    </form>
  );
  return state.enrolled ? (
    <AuthCard title="Enter your code" description="Open your authenticator app and enter the 6-digit code for TranTech Phone Planner." footer={footer}>
      <VerifyForm />
    </AuthCard>
  ) : (
    <AuthCard title="Set up two-step verification" description="Staff accounts need an authenticator app such as Microsoft Authenticator, Google Authenticator or 1Password." footer={footer}>
      <EnrollForm />
    </AuthCard>
  );
}
