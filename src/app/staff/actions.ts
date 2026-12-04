"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { DEV_STAFF_COOKIE } from "@/lib/auth/staff";
import { ssoEnabled } from "@/lib/auth/sso";
import { supabaseServer } from "@/lib/auth/supabase";
import { fingerprint, signValue } from "@/lib/crypto";
import { sql } from "@/lib/db";
import { env, localDevAuthEnabled } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export type FormState = { error?: string; message?: string } | undefined;

async function limited(bucket: string, limit: number) {
  const h = await headers();
  return !(await rateLimit(`${bucket}:${fingerprint(clientIp(h), h.get("user-agent"))}`, limit, 900));
}

async function recordSecurityEvent(action: string, summary: string, actorId: string | null) {
  await sql()`insert into app.audit_events (actor_type, actor_id, action, entity_type, entity_id, summary)
              values (${actorId ? "staff" : "system"}::app.actor_type, ${actorId}, ${action}, 'staff', ${actorId}, ${summary})`;
}

/** Starts "Sign in with Microsoft" (Supabase Azure provider, PKCE). Access is decided in /auth/callback. */
export async function signInWithMicrosoft() {
  if (!ssoEnabled()) redirect("/staff/sign-in?error=sso");
  if (await limited("staff-sso", 20)) redirect("/staff/sign-in?error=rate");
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "azure",
    options: { redirectTo: `${env().APP_BASE_URL}/auth/callback`, scopes: "email" },
  });
  if (error || !data.url) redirect("/staff/sign-in?error=sso");
  redirect(data.url);
}

/** Local development only: pick a seeded staff member. Refuses to run unless local dev auth is enabled. */
export async function devSignIn(form: FormData) {
  if (!localDevAuthEnabled()) throw new Error("Local developer sign-in is disabled.");
  const id = z.string().uuid().parse(form.get("staffId"));
  const [p] = await sql()<{ isActive: boolean }[]>`select is_active from app.staff_profiles where id = ${id}`;
  if (!p?.isActive) redirect("/staff/sign-in?error=inactive");
  (await cookies()).set(DEV_STAFF_COOKIE, signValue(id), { httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 8 * 3600 });
  await recordSecurityEvent("auth.signed_in", "Signed in (local developer mode)", id);
  redirect("/app");
}

export async function enrollFactor(): Promise<{ factorId: string; qr: string; secret: string } | { error: string }> {
  const supabase = await supabaseServer();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  // Remove abandoned, unverified factors so enrolment can be restarted cleanly.
  for (const f of factors?.all ?? []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) return { error: "We couldn't start authenticator setup. Reload the page to try again." };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyFactor(_: FormState, form: FormData): Promise<FormState> {
  if (await limited("staff-mfa", 10)) return { error: "Too many attempts. Wait 15 minutes and try again." };
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Enter the 6-digit code from your authenticator app." };
  const supabase = await supabaseServer();
  let factorId = String(form.get("factorId") ?? "");
  if (!factorId) {
    const { data } = await supabase.auth.mfa.listFactors();
    factorId = data?.totp?.find((f) => f.status === "verified")?.id ?? "";
  }
  if (!factorId) return { error: "No authenticator is set up for this account." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: "That code didn't work. Codes change every 30 seconds — try the current one." };
  const { data: claims } = await supabase.auth.getClaims();
  await recordSecurityEvent("auth.mfa_verified", "Completed MFA", (claims?.claims?.sub as string) ?? null);
  redirect("/app");
}

export async function signOut() {
  const store = await cookies();
  if (localDevAuthEnabled()) {
    store.delete(DEV_STAFF_COOKIE);
  } else {
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.getClaims();
    await supabase.auth.signOut({ scope: "local" });
    if (data?.claims?.sub) await recordSecurityEvent("auth.signed_out", "Signed out", data.claims.sub as string);
  }
  redirect("/staff/sign-in");
}
