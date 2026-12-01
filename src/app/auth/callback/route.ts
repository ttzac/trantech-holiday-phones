import { NextResponse, type NextRequest } from "next/server";
import { isAllowedSsoEmail, ssoEnabled } from "@/lib/auth/sso";
import { supabaseServer } from "@/lib/auth/supabase";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { logError } from "@/lib/http";

/**
 * OAuth return point for "Sign in with Microsoft" (PKCE code flow).
 * A Microsoft account alone grants nothing: it must be in an allowed company domain AND already
 * have an active staff profile (created by an administrator). Anyone else is signed straight out.
 */
export async function GET(req: NextRequest) {
  const base = env().APP_BASE_URL;
  const fail = (reason: string) => NextResponse.redirect(new URL(`/staff/sign-in?error=${reason}`, base));
  if (!ssoEnabled()) return fail("sso");
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return fail("sso");

  try {
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail("sso");
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) return fail("sso");

    const email = user.email?.toLowerCase() ?? null;
    const [profile] = await sql()<{ isActive: boolean }[]>`select is_active from app.staff_profiles where id = ${user.id}`;
    if (!isAllowedSsoEmail(email) || !profile?.isActive) {
      await sql()`insert into app.audit_events (actor_type, action, entity_type, summary, metadata)
                  values ('system', 'auth.sso_refused', 'staff', 'Microsoft sign-in refused', ${sql().json({ reason: !isAllowedSsoEmail(email) ? "domain" : "no_staff_profile" })})`;
      await supabase.auth.signOut();
      return fail("no-access");
    }
    await sql()`insert into app.audit_events (actor_type, actor_id, action, entity_type, entity_id, summary)
                values ('staff', ${user.id}, 'auth.signed_in', 'staff', ${user.id}, 'Signed in with Microsoft (first step)')`;
    return NextResponse.redirect(new URL("/staff/mfa", base));
  } catch (e) {
    logError("auth.callback", e);
    return fail("sso");
  }
}
