import type { Staff } from "@/lib/auth/staff";
import { sql } from "@/lib/db";

export const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
export const TECH_ID = "00000000-0000-4000-8000-000000000002";
export const VIEWER_ID = "00000000-0000-4000-8000-000000000003";
export const FORMER_ID = "00000000-0000-4000-8000-000000000004";
export const CLIENT_A = "10000000-0000-4000-8000-000000000001"; // Harbourside Dental (QLD, 2 locations)
export const CLIENT_B = "10000000-0000-4000-8000-000000000002"; // Ridgeway Accounting (NSW)

export function staff(id: string, role: Staff["role"], aal: "aal1" | "aal2" = "aal2"): Staff {
  return { id, email: `${id}@example.test`, fullName: role, role, mode: "local", claims: { sub: id, email: `${id}@example.test`, aal: aal as "aal2", role: "authenticated" } };
}
export const admin = staff(ADMIN_ID, "admin");
export const tech = staff(TECH_ID, "technician");
export const viewer = staff(VIEWER_ID, "read_only");

export const meta = { fingerprint: "test-fingerprint" };

/** Future-dated Christmas period relative to today so validation ("dates in the past") passes. */
export function futurePeriod() {
  const y = new Date().getUTCFullYear() + 1;
  return { start: `${y}-12-24`, end: `${y + 1}-01-02`, year: y };
}

export async function invitationForClient(campaignId: string, clientId: string) {
  const [row] = await sql()<{ id: string }[]>`select id from app.invitations where campaign_id = ${campaignId} and client_id = ${clientId} and status <> 'revoked'`;
  return row?.id;
}

export function tokenFromLink(link: string) {
  return new URL(link).hash.replace("#k=", "");
}

/**
 * Opens a portal session the way a person does: ask for an emailed code, read it, enter it. The code
 * is read by decrypting the stored ciphertext (no email is sent in tests). Earlier challenges for the
 * invitation are cleared first so repeated opens in one test run don't trip the resend limits that
 * their own test covers.
 */
export async function startSession(token: string, m = meta): Promise<{ ok: true; sessionToken: string; maxAge: number } | { ok: false; state?: string; reason: string }> {
  const { confirmVerification, requestCode } = await import("@/lib/portal/verification");
  const { hashToken, decryptToken } = await import("@/lib/crypto");
  await sql()`delete from app.portal_challenges where invitation_id in (select id from app.invitations where token_hash = ${hashToken(token, "invitation")})`;
  const sent = await requestCode(token, m);
  if (!sent.ok) return sent.reason === "state" ? { ok: false, state: sent.state, reason: "state" } : { ok: false, reason: sent.reason };
  const [row] = await sql()<{ ciphertext: string }[]>`select code_ciphertext as ciphertext from app.portal_challenges where id = ${sent.challengeId}`;
  return confirmVerification(token, sent.challengeId, decryptToken(row.ciphertext), m);
}
