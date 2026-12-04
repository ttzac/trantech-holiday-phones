import "server-only";
import { randomUUID } from "node:crypto";
import { encryptToken, generateVerificationCode, hashVerificationCode, isWellFormedToken, safeEqual } from "../crypto";
import { withSystemTx } from "../db";
import { localDevAuthEnabled } from "../env";
import { enqueueEmail } from "../email/outbox";
import { findInvitation, invitationState, openSession, type InvitationState, type Meta } from "./service";

/**
 * Email verification for the client portal.
 *
 * Holding an invitation link is not enough to open the portal: after a bot check, a six-digit code
 * is emailed to the address the invitation went to, and must be entered. Only then does
 * `openSession` run. Wrong guesses are capped per code, new codes are capped per invitation, and
 * every code is short-lived and single use.
 */

export const CODE_TTL_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 45;
const MAX_CODES_PER_HOUR = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "jane.doe@example.com" → "j•••@example.com". Enough to recognise, not enough to learn the address. */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}•••@${domain}`;
}

export type RequestCodeResult =
  | { ok: true; challengeId: string; sentTo: string; expiresInSeconds: number; resendInSeconds: number }
  | { ok: false; reason: "state"; state: InvitationState }
  | { ok: false; reason: "no_email" }
  | { ok: false; reason: "wait"; retryAfterSeconds: number }
  | { ok: false; reason: "too_many" };

/**
 * Creates a code for an invitation and queues the email. The caller has already passed the bot
 * check. The code is stored hashed (to check) and encrypted (to render the email at send time);
 * it never appears in the outbox params or any log.
 */
export async function requestCode(token: string, meta: Meta): Promise<RequestCodeResult> {
  if (!isWellFormedToken(token)) return { ok: false, reason: "state", state: "invalid" };
  return withSystemTx({ type: "client" }, async (tx) => {
    const row = await findInvitation(tx, token);
    const state = invitationState(row);
    if (state !== "ok" || !row) return { ok: false as const, reason: "state" as const, state };

    // Serialise concurrent requests for the same invitation so the limits below can't be raced.
    await tx`select 1 from app.invitations where id = ${row.id} for update`;

    const [recent] = await tx<{ lastAgeSeconds: number | null; lastHour: number }[]>`
      select extract(epoch from now() - max(created_at))::int as last_age_seconds,
             count(*) filter (where created_at > now() - interval '1 hour')::int as last_hour
        from app.portal_challenges where invitation_id = ${row.id}`;
    if (recent.lastAgeSeconds !== null && recent.lastAgeSeconds < RESEND_COOLDOWN_SECONDS) {
      return { ok: false as const, reason: "wait" as const, retryAfterSeconds: RESEND_COOLDOWN_SECONDS - recent.lastAgeSeconds };
    }
    if (recent.lastHour >= MAX_CODES_PER_HOUR) return { ok: false as const, reason: "too_many" as const };

    // The code goes to the same person the invitation email went to (primary contact first).
    const [contact] = await tx<{ fullName: string | null; email: string }[]>`
      select c2.full_name, c2.email
        from app.campaign_participants p
        join app.client_contacts c2 on
             (p.recipient_contact_id is not null and c2.id = p.recipient_contact_id)
          or (p.recipient_contact_id is null and c2.client_id = p.client_id and c2.receives_invitations)
       where p.id = ${row.participantId} and c2.email is not null
       order by c2.is_primary desc, c2.created_at
       limit 1`;
    if (!contact) return { ok: false as const, reason: "no_email" as const };

    // Only the newest code works.
    await tx`update app.portal_challenges set closed_at = now(), code_ciphertext = null where invitation_id = ${row.id} and consumed_at is null and closed_at is null`;

    const code = generateVerificationCode();
    const hint = maskEmail(contact.email);
    const challengeId = randomUUID(); // the hash is bound to the id, so choose it before inserting
    await tx`
      insert into app.portal_challenges (id, invitation_id, code_hash, code_ciphertext, recipient_hint, expires_at, client_fingerprint)
      values (${challengeId}, ${row.id}, ${hashVerificationCode(challengeId, code)}, ${encryptToken(code)}, ${hint},
              now() + make_interval(mins => ${CODE_TTL_MINUTES}), ${meta.fingerprint})`;

    await enqueueEmail(tx, {
      kind: "verification_code",
      dedupeKey: `verify:${challengeId}`,
      to: contact.email,
      toName: contact.fullName,
      subject: "Your TranTech verification code",
      params: { challengeId: challengeId, businessName: row.businessName, minutes: CODE_TTL_MINUTES },
      campaignId: row.campaignId,
      invitationId: row.id,
      clientId: row.clientId,
    });
    await tx`
      insert into app.invitation_events (invitation_id, kind, client_fingerprint)
      values (${row.id}, 'verification_sent', ${meta.fingerprint})`;

    // Local development without an email provider: the only way to read a code is the server console.
    if (localDevAuthEnabled()) console.info(`[dev] portal verification code for ${hint}: ${code}`);

    return { ok: true as const, challengeId: challengeId, sentTo: hint, expiresInSeconds: CODE_TTL_MINUTES * 60, resendInSeconds: RESEND_COOLDOWN_SECONDS };
  });
}

export type ConfirmResult =
  | { ok: true; sessionToken: string; maxAge: number }
  | { ok: false; reason: "state"; state: InvitationState }
  | { ok: false; reason: "wrong"; attemptsLeft: number }
  | { ok: false; reason: "expired" | "locked" | "malformed" };

/**
 * Checks a code and, only if it is right, opens the session. Every guess is counted in the same
 * statement that reads the code hash, so concurrent guesses cannot exceed the attempt cap, and a
 * code that has been used, replaced, locked or has expired can never succeed.
 */
export async function confirmVerification(token: string, challengeId: unknown, code: unknown, meta: Meta): Promise<ConfirmResult> {
  if (!isWellFormedToken(token)) return { ok: false, reason: "state", state: "invalid" };
  if (typeof challengeId !== "string" || !UUID.test(challengeId) || typeof code !== "string" || !/^\d{6}$/.test(code)) {
    return { ok: false, reason: "malformed" };
  }
  return withSystemTx({ type: "client" }, async (tx) => {
    const row = await findInvitation(tx, token);
    const state = invitationState(row);
    if (state !== "ok" || !row) return { ok: false as const, reason: "state" as const, state };

    // Count this guess and fetch the hash atomically. Scoped to this invitation, so a code can't be
    // used with another invitation's link.
    const [c] = await tx<{ codeHash: Buffer; attempts: number; maxAttempts: number }[]>`
      update app.portal_challenges
         set attempts = attempts + 1
       where id = ${challengeId} and invitation_id = ${row.id}
         and consumed_at is null and closed_at is null and expires_at > now() and attempts < max_attempts
      returning code_hash, attempts, max_attempts`;
    if (!c) {
      const [old] = await tx<{ expired: boolean; locked: boolean }[]>`
        select expires_at <= now() as expired, (closed_at is not null or consumed_at is not null or attempts >= max_attempts) as locked
          from app.portal_challenges where id = ${challengeId} and invitation_id = ${row.id}`;
      return { ok: false as const, reason: old?.locked ? ("locked" as const) : ("expired" as const) };
    }

    if (!safeEqual(c.codeHash, hashVerificationCode(challengeId, code))) {
      const attemptsLeft = c.maxAttempts - c.attempts;
      if (attemptsLeft <= 0) await tx`update app.portal_challenges set closed_at = now(), code_ciphertext = null where id = ${challengeId}`;
      await tx`insert into app.invitation_events (invitation_id, kind, detail, client_fingerprint) values (${row.id}, 'verification_failed', ${tx.json({ attemptsLeft })}, ${meta.fingerprint})`;
      return { ok: false as const, reason: "wrong" as const, attemptsLeft };
    }

    // Single use: only one concurrent correct submission can win.
    const [won] = await tx<{ id: string }[]>`
      update app.portal_challenges set consumed_at = now(), code_ciphertext = null
       where id = ${challengeId} and consumed_at is null and closed_at is null
      returning id`;
    if (!won) return { ok: false as const, reason: "locked" as const };

    await tx`insert into app.invitation_events (invitation_id, kind, client_fingerprint) values (${row.id}, 'verified', ${meta.fingerprint})`;
    const session = await openSession(tx, row, meta);
    return { ok: true as const, ...session };
  });
}
