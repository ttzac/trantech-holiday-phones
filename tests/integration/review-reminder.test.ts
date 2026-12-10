import { expect, it, vi } from "vitest";
import { sql } from "@/lib/db";
import { processOutbox } from "@/lib/email/dispatch";
import { queueReviewReminder, resolveSession, submitRequest } from "@/lib/portal/service";
import { emptyDraft } from "@/lib/portal/schema";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink } from "@/lib/staff/campaigns";
import { admin, CLIENT_A, CLIENT_B, futurePeriod, invitationForClient, meta, startSession, tokenFromLink } from "../support/fixtures";

vi.mock("@/lib/env", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/env")>(),
  emailConfigured: () => true,
}));

it("sends one reminder after five minutes and skips a request that was submitted", async () => {
  const { start, end, year } = futurePeriod();
  const campaignId = await createCampaign(admin, {
    name: "Review reminder check", kind: "christmas", periodStart: start, periodEnd: end,
    responseDeadline: `${year}-12-10`, invitationExpiresOn: `${year + 1}-01-15`,
    sendAt: null, reminderIntervalDays: 3, maxReminders: 2, introMessage: "",
    holidayPhrase: "the break", defaultTemplateId: null, holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_A, CLIENT_B]);
  await launchCampaign(admin, campaignId);

  const sessions = [];
  for (const client of [CLIENT_A, CLIENT_B]) {
    const invitation = (await invitationForClient(campaignId, client))!;
    const token = tokenFromLink(await revealInvitationLink(admin, invitation));
    const start = await startSession(token, meta);
    if (!start.ok) throw new Error(start.reason);
    const session = await resolveSession(start.sessionToken);
    if (!session) throw new Error("Missing session");
    sessions.push(session);
    await queueReviewReminder(session, 0);
    await queueReviewReminder(session, 0);
  }
  const submitted = await submitRequest(sessions[1]!, { ...emptyDraft(), operation: "normal" }, crypto.randomUUID(), meta);
  expect(submitted.ok).toBe(true);
  const db = sql();
  await db`update app.email_outbox set status = 'cancelled' where campaign_id = ${campaignId} and kind <> 'review_reminder' and status = 'queued'`;

  const rows = () => db<{ id: string; clientId: string; status: string; delayMs: number }[]>`
    select id, client_id, status, extract(epoch from next_attempt_at - created_at)::float * 1000 as delay_ms
    from app.email_outbox where campaign_id = ${campaignId} and kind = 'review_reminder' order by client_id`;
  const queued = await rows();
  expect(queued).toHaveLength(2);
  for (const row of queued) {
    expect(row.status).toBe("queued");
    expect(row.delayMs).toBeGreaterThan(299_000);
    expect(row.delayMs).toBeLessThanOrEqual(301_000);
  }

  const send = vi.fn(async (_url: string, _options: RequestInit) => Response.json({ id: crypto.randomUUID() }));
  const keys = new Set(queued.map(row => "outbox-" + row.id));
  const reminderSends = () => send.mock.calls.filter(([, options]) => keys.has(new Headers(options.headers).get("Idempotency-Key") ?? ""));
  vi.stubGlobal("fetch", send);
  try {
    await processOutbox(50);
    expect(reminderSends()).toHaveLength(0);
    // Advance the outbox clock while keeping the five-minute delay assertion above independent.
    await db`update app.email_outbox set next_attempt_at = next_attempt_at - interval '5 minutes'
      where campaign_id = ${campaignId} and kind = 'review_reminder'`;
    await processOutbox(50);
    expect(reminderSends()).toHaveLength(1);
    const [url, options] = reminderSends()[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(String(options.body))).toMatchObject({
      subject: "Your phone arrangements are still waiting to be sent",
      tags: [{ name: "kind", value: "review_reminder" }],
    });
    expect((await rows()).map(({ clientId, status }) => [clientId, status])).toEqual([
      [CLIENT_A, "sent"],
      [CLIENT_B, "cancelled"],
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});

