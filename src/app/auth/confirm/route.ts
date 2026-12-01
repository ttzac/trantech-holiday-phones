import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/auth/supabase";

/**
 * Landing point for Supabase invite and password-recovery emails (token-hash flow).
 * Configure the Supabase email templates to link to:
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite      (Invite user)
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery    (Reset password)
 */
export async function GET(req: NextRequest) {
  const tokenHash = req.nextUrl.searchParams.get("token_hash");
  const type = req.nextUrl.searchParams.get("type") as EmailOtpType | null;
  const fail = NextResponse.redirect(new URL("/staff/sign-in?error=link", req.url));
  if (!tokenHash || (type !== "invite" && type !== "recovery")) return fail;
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return fail;
  // Both flows continue by setting a password, then enrolling MFA.
  return NextResponse.redirect(new URL("/staff/update-password", req.url));
}
