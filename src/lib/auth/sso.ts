import "server-only";
import { env, supabaseConfigured } from "../env";

/** Domains whose Microsoft 365 accounts may sign in as staff. Empty when SSO is not configured. */
export function ssoAllowedDomains(): string[] {
  return (env().STAFF_SSO_ALLOWED_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

export function ssoEnabled(): boolean {
  return supabaseConfigured() && ssoAllowedDomains().length > 0;
}

/** True when `email` belongs to one of the allowed domains (exact match, so sub-domains don't slip through). */
export function isAllowedSsoEmail(email: string | null | undefined, domains: string[] = ssoAllowedDomains()): boolean {
  if (!email) return false;
  const at = email.lastIndexOf("@");
  if (at < 1 || at !== email.indexOf("@")) return false;
  return domains.includes(email.slice(at + 1).trim().toLowerCase());
}

/** The identity provider a Supabase user signed in with most recently, from the verified JWT. */
export function signInProvider(claims: { app_metadata?: { provider?: string } } | null | undefined): string | null {
  return claims?.app_metadata?.provider ?? null;
}
