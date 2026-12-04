import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { decryptToken, generateVerificationCode, hashToken } from "@/lib/crypto";
import { sql } from "@/lib/db";
import { processOutbox } from "@/lib/email/dispatch";
import { renderEmail } from "@/lib/email/templates";
import { resolveSession } from "@/lib/portal/service";
import { confirmVerification, maskEmail, requestCode } from "@/lib/portal/verification";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink, revokeInvitation } from "@/lib/staff/campaigns";
import { admin, CLIENT_A, CLIENT_B, futurePeriod, invitationForClient, meta, tokenFromLink } from "../support/fixtures";

const { start, end, year } = futurePeriod();
let tokenA: string;
let tokenB: string;
let invitationA: string;
let campaignId: string;

/** Reads the code for a challenge by decrypting what the server stored (no email is sent in tests). */
async function codeFor(challengeId: string): Promise<string> {
  const [row] = await sql()<{ ciphertext: string | null }[]>`select code_ciphertext as ciphertext from app.portal_challenges where id = ${challengeId}`;
  return decryptToken(row.ciphertext!);
}
const wrongCodeFor = (right: string) => (right === "000000" ? "000001" : "000000");

/** Clears earlier challenges for an invitation so one test's limits don't leak into the next. */
const reset = (token: string) =>
  sql()`delete from app.portal_challenges where invitation_id in (select id from app.invitations where token_hash = ${hashToken(token, "invitation")})`;

async function ask(token: string) {
  const r = await requestCode(token, meta);
  if (!r.ok) throw new Error(`requestCode failed: ${r.reason}`);
  return r;
}

beforeAll(async () => {
  campaignId = await createCampaign(admin, {
    name: `Verification ${year}`, kind: "christmas", periodStart: start, periodEnd: end, responseDeadline: `${year}-12-10`, invitationExpiresOn: `${year + 1}-01-15`,
    sendAt: null, reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "the break", defaultTemplateId: null, holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_A, CLIENT_B]);
  await launchCampaign(admin, campaignId);
  invitationA = (await invitationForClient(campaignId, CLIENT_A))!;
  tokenA = tokenFromLink(await revealInvitationLink(admin, invitationA));
  tokenB = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, CLIENT_B))!));
});

describe("emailed verification code", () => {
  it("masks the address and never stores or queues the code in plain text", async () => {
    await reset(tokenA);
    const r = await ask(tokenA);
    expect(r.sentTo).toMatch(/^.•••@.+\..+$/);
    expect(maskEmail("jane.doe@example.com")).toBe("j•••@example.com");

    const code = await codeFor(r.challengeId);
    expect(code).toMatch(/^\d{6}$/);
    const [ch] = await sql()<{ codeHash: Buffer; recipientHint: string }[]>`select code_hash, recipient_hint from app.portal_challenges where id = ${r.challengeId}`;
    expect(ch.codeHash.toString("utf8")).not.toContain(code);
    expect(ch.recipientHint).toBe(r.sentTo);

    const [mail] = await sql()<{ kind: string; params: unknown; toEmail: string; status: string }[]>`select kind, params, to_email, status from app.email_outbox where dedupe_key = ${`verify:${r.challengeId}`}`;
    expect(mail.kind).toBe("verification_code");
    expect(JSON.stringify(mail.params)).not.toContain(code);
    expect(mail.status).toBe("queued");
  });

  it("is emailed through the outbox, and an unconfigured provider is reported honestly", async () => {
    await reset(tokenA);
    const r = await ask(tokenA);
    const stats = await processOutbox(50);
    expect(stats.sent).toBe(0);
    const [mail] = await sql()<{ status: string }[]>`select status from app.email_outbox where dedupe_key = ${`verify:${r.challengeId}`}`;
    expect(mail.status).toBe("not_configured");
  });

  it("renders the code into the email at send time only", () => {
    const base = { kind: "verification_code", subject: "x", baseUrl: "http://localhost:3000", company: { name: "TranTech", email: "a@b.c", phone: "" } };
    const ok = renderEmail({ ...base, params: { code: "482913", businessName: "Harbourside <b>", minutes: 10 } });
    expect(ok?.html).toContain("482913");
    expect(ok?.text).toContain("482913");
    expect(ok?.html).not.toContain("Harbourside <b>"); // escaped
    expect(renderEmail({ ...base, params: { businessName: "x", minutes: 10 } })).toBeNull(); // no code, no email
    expect(renderEmail({ ...base, params: { code: "12ab56", businessName: "x", minutes: 10 } })).toBeNull();
  });

  it("opens a session only with the right code, and only once", async () => {
    await reset(tokenA);
    const r = await ask(tokenA);
    const code = await codeFor(r.challengeId);

    const wrong = await confirmVerification(tokenA, r.challengeId, wrongCodeFor(code), meta);
    expect(wrong).toMatchObject({ ok: false, reason: "wrong", attemptsLeft: 4 });
    expect(await sql()`select 1 from app.client_sessions where invitation_id = ${invitationA}`).toHaveLength(0);

    const ok = await confirmVerification(tokenA, r.challengeId, code, meta);
    expect(ok.ok).toBe(true);
    const session = await resolveSession(ok.ok ? ok.sessionToken : "");
    expect(session?.invitationId).toBe(invitationA);

    // The same code can't be replayed, and the plaintext is gone.
    expect(await confirmVerification(tokenA, r.challengeId, code, meta)).toMatchObject({ ok: false, reason: "locked" });
    const [row] = await sql()<{ ciphertext: string | null }[]>`select code_ciphertext as ciphertext from app.portal_challenges where id = ${r.challengeId}`;
    expect(row.ciphertext).toBeNull();
  });

  it("locks after five wrong guesses, even if the right code follows", async () => {
    await reset(tokenA);
    const r = await ask(tokenA);
    const code = await codeFor(r.challengeId);
    for (let i = 4; i >= 0; i--) {
      expect(await confirmVerification(tokenA, r.challengeId, wrongCodeFor(code), meta)).toMatchObject({ ok: false, reason: "wrong", attemptsLeft: i });
    }
    expect(await confirmVerification(tokenA, r.challengeId, code, meta)).toMatchObject({ ok: false, reason: "locked" });
    const [row] = await sql()<{ ciphertext: string | null; attempts: number }[]>`select code_ciphertext as ciphertext, attempts from app.portal_challenges where id = ${r.challengeId}`;
    expect(row.ciphertext).toBeNull();
    expect(row.attempts).toBe(5);
  });

  it("only the newest code works", async () => {
    await reset(tokenA);
    const first = await ask(tokenA);
    const firstCode = await codeFor(first.challengeId);
    await sql()`update app.portal_challenges set created_at = created_at - interval '2 minutes', expires_at = expires_at - interval '2 minutes' where id = ${first.challengeId}`; // past the resend cooldown
    const second = await ask(tokenA);
    expect(await confirmVerification(tokenA, first.challengeId, firstCode, meta)).toMatchObject({ ok: false, reason: "locked" });
    expect((await confirmVerification(tokenA, second.challengeId, await codeFor(second.challengeId), meta)).ok).toBe(true);
  });

  it("refuses an expired code", async () => {
    await reset(tokenA);
    const r = await ask(tokenA);
    const code = await codeFor(r.challengeId);
    await sql()`update app.portal_challenges set created_at = now() - interval '20 minutes', expires_at = now() - interval '10 minutes' where id = ${r.challengeId}`;
    expect(await confirmVerification(tokenA, r.challengeId, code, meta)).toMatchObject({ ok: false, reason: "expired" });
  });

  it("a code for one invitation can't open another", async () => {
    await reset(tokenA);
    await reset(tokenB);
    const a = await ask(tokenA);
    const codeA = await codeFor(a.challengeId);
    const forB = await confirmVerification(tokenB, a.challengeId, codeA, meta);
    expect(forB.ok).toBe(false);
    // …and the failed attempt didn't burn A's code.
    expect((await confirmVerification(tokenA, a.challengeId, codeA, meta)).ok).toBe(true);
  });

  it("rejects malformed input without touching the database", async () => {
    const id = randomUUID();
    expect(await confirmVerification(tokenA, "not-a-uuid", "123456", meta)).toMatchObject({ ok: false, reason: "malformed" });
    expect(await confirmVerification(tokenA, id, "12345", meta)).toMatchObject({ ok: false, reason: "malformed" });
    expect(await confirmVerification(tokenA, id, "12345a", meta)).toMatchObject({ ok: false, reason: "malformed" });
    expect(await confirmVerification(tokenA, id, 123456 as never, meta)).toMatchObject({ ok: false, reason: "malformed" });
    expect(await confirmVerification("short", id, "123456", meta)).toMatchObject({ ok: false, reason: "state", state: "invalid" });
    expect(await confirmVerification(tokenA, id, "123456", meta)).toMatchObject({ ok: false }); // unknown challenge
    expect(await requestCode("A".repeat(43), meta)).toMatchObject({ ok: false, reason: "state", state: "invalid" });
  });

  it("limits how fast and how often codes can be requested", async () => {
    await reset(tokenA);
    await ask(tokenA);
    expect(await requestCode(tokenA, meta)).toMatchObject({ ok: false, reason: "wait" });

    for (let i = 0; i < 4; i++) {
      await sql()`update app.portal_challenges set created_at = created_at - interval '2 minutes' where invitation_id = ${invitationA}`;
      await ask(tokenA);
    }
    await sql()`update app.portal_challenges set created_at = created_at - interval '2 minutes' where invitation_id = ${invitationA}`;
    expect(await requestCode(tokenA, meta)).toMatchObject({ ok: false, reason: "too_many" });
  });

  it("can't be requested when there is nobody to email", async () => {
    await reset(tokenB);
    await sql()`update app.client_contacts set receives_invitations = false where client_id = ${CLIENT_B}`;
    try {
      expect(await requestCode(tokenB, meta)).toMatchObject({ ok: false, reason: "no_email" });
    } finally {
      await sql()`update app.client_contacts set receives_invitations = true where client_id = ${CLIENT_B}`;
    }
  });

  it("an unused code is never emailed once it has been replaced", async () => {
    await reset(tokenA);
    const first = await ask(tokenA);
    await sql()`update app.portal_challenges set created_at = created_at - interval '2 minutes' where id = ${first.challengeId}`;
    await ask(tokenA); // closes the first
    await processOutbox(50);
    const [mail] = await sql()<{ status: string }[]>`select status from app.email_outbox where dedupe_key = ${`verify:${first.challengeId}`}`;
    expect(mail.status).toBe("cancelled");
  });

  it("stops working the moment the invitation is revoked", async () => {
    await reset(tokenB);
    const r = await ask(tokenB);
    const code = await codeFor(r.challengeId);
    await revokeInvitation(admin, (await invitationForClient(campaignId, CLIENT_B))!, "test");
    expect(await confirmVerification(tokenB, r.challengeId, code, meta)).toMatchObject({ ok: false, reason: "state", state: "revoked" });
    expect(await requestCode(tokenB, meta)).toMatchObject({ ok: false, reason: "state", state: "revoked" });
  });

  it("generates well-spread six-digit codes", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const c = generateVerificationCode();
      expect(c).toMatch(/^\d{6}$/);
      seen.add(c);
    }
    expect(seen.size).toBeGreaterThan(290);
  });

  it("the challenge table is closed to every API role", async () => {
    const grants = await sql()<{ grantee: string }[]>`select grantee from information_schema.role_table_grants where table_schema = 'app' and table_name = 'portal_challenges' and grantee in ('anon', 'authenticated', 'public')`;
    expect(grants).toHaveLength(0);
    const [t] = await sql()<{ rls: boolean }[]>`select relrowsecurity as rls from pg_class where oid = 'app.portal_challenges'::regclass`;
    expect(t.rls).toBe(true);
  });
});
