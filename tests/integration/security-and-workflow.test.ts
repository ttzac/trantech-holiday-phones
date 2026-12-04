import { beforeAll, describe, expect, it } from "vitest";
import { asStaff } from "@/lib/auth/staff";
import { sql, withStaffTx } from "@/lib/db";
import { processOutbox } from "@/lib/email/dispatch";
import { enqueueEmail } from "@/lib/email/outbox";
import { runTick } from "@/lib/jobs/tick";
import { resolveSession, submitRequest } from "@/lib/portal/service";
import { emptyDraft, type Draft } from "@/lib/portal/schema";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink } from "@/lib/staff/campaigns";
import { assignRequest, reopenRequest, setChecklistItem, transitionRequest, WorkflowError } from "@/lib/staff/requests";
import { admin, CLIENT_A, FORMER_ID, futurePeriod, invitationForClient, meta, staff, startSession, tech, TECH_ID, tokenFromLink, viewer } from "../support/fixtures";

const { start, end, year } = futurePeriod();

describe("row-level security", () => {
  const count = (s: typeof admin, table: string) => withStaffTx(s.claims, async (tx) => (await tx.unsafe(`select count(*)::int as n from app.${table}`))[0].n as number);

  it("lets active MFA-verified staff read operational data", async () => {
    expect(await count(viewer, "clients")).toBeGreaterThan(0);
    expect(await count(tech, "holidays")).toBeGreaterThan(200);
  });
  it("hides everything from staff without MFA (aal1)", async () => {
    expect(await count(staff(admin.id, "admin", "aal1"), "clients")).toBe(0);
  });
  it("hides everything from deactivated staff immediately", async () => {
    expect(await count(staff(FORMER_ID, "technician"), "clients")).toBe(0);
  });
  it("hides everything from an authenticated user with no staff profile", async () => {
    expect(await count(staff("99999999-9999-4999-8999-999999999999", "admin"), "clients")).toBe(0);
  });
  it("stops read-only staff changing anything", async () => {
    const updated = await withStaffTx(viewer.claims, (tx) => tx`update app.clients set internal_notes = 'hacked' returning id`);
    expect(updated.length).toBe(0);
    await expect(withStaffTx(viewer.claims, (tx) => tx`insert into app.campaigns (name, kind, period_start, period_end, invitation_expires_at) values ('x', 'custom', current_date, current_date, now())`)).rejects.toThrow(/row-level security/);
  });
  it("stops technicians editing the client directory or settings (admin only)", async () => {
    expect((await withStaffTx(tech.claims, (tx) => tx`update app.clients set internal_notes = 'x' returning id`)).length).toBe(0);
    expect((await withStaffTx(tech.claims, (tx) => tx`update app.settings set company_name = 'x' returning id`)).length).toBe(0);
    expect((await withStaffTx(tech.claims, (tx) => tx`update app.staff_profiles set role = 'admin' where id = ${TECH_ID} returning id`)).length).toBe(0);
  });
  it("keeps client sessions and rate limits out of reach of every staff role", async () => {
    await expect(withStaffTx(admin.claims, (tx) => tx`select * from app.client_sessions`)).rejects.toThrow(/permission denied/);
    await expect(withStaffTx(admin.claims, (tx) => tx`select * from app.rate_limits`)).rejects.toThrow(/permission denied/);
  });
  it("restricts the audit log to administrators and makes it append-only", async () => {
    await withStaffTx(admin.claims, (tx) => tx`select app.write_audit('settings.updated', 'settings', null, null, 'test entry', '{}'::jsonb)`);
    expect(await count(tech, "audit_events")).toBe(0);
    expect(await count(admin, "audit_events")).toBeGreaterThan(0);
    await expect(sql()`update app.audit_events set summary = 'tampered'`).rejects.toThrow(/append-only/);
    await expect(sql()`delete from app.audit_events`).rejects.toThrow(/append-only/);
    await expect(withStaffTx(admin.claims, (tx) => tx`insert into app.audit_events (actor_type, action, entity_type, summary) values ('staff', 'x.y', 'x', 'forged')`)).rejects.toThrow(/permission denied/);
  });
  it("prevents removing the last administrator", async () => {
    await expect(withStaffTx(admin.claims, (tx) => tx`update app.staff_profiles set role = 'technician' where id = ${admin.id}`)).rejects.toThrow(/at least one active administrator/);
  });
});

describe("request workflow", () => {
  let campaignId: string;
  let requestId: string;
  let session: NonNullable<Awaited<ReturnType<typeof resolveSession>>>;
  const draft = (patch: Partial<Draft> = {}): Draft => ({
    ...emptyDraft(),
    operation: "closed",
    periods: [{ id: "p", kind: "closed", label: "", holidayId: null, startDate: `${year}-12-24`, startTime: "12:00", endDate: `${year + 1}-01-02`, endTime: "08:30", dailyOpen: "", dailyClose: "" }],
    callOption: "forward",
    forwardNumber: "0412 345 678",
    greetingMode: "template",
    greetingText: "Thank you for calling. Please hold while we transfer your call.",
    contactName: "Jordan",
    contactEmail: "jordan@harbourside.example",
    ...patch,
  });

  beforeAll(async () => {
    campaignId = await createCampaign(admin, { name: `Workflow ${year}`, kind: "shutdown", periodStart: start, periodEnd: end, responseDeadline: null, invitationExpiresOn: `${year + 1}-01-20`, sendAt: null, reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "", defaultTemplateId: null, holidayIds: [] });
    await addParticipants(admin, campaignId, [CLIENT_A]);
    await launchCampaign(admin, campaignId);
    const token = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, CLIENT_A))!));
    const s = await startSession(token, meta);
    session = (await resolveSession(s.ok ? s.sessionToken : ""))!;
    const r = await submitRequest(session, draft(), crypto.randomUUID(), meta);
    expect(r.ok).toBe(true);
    requestId = (await sql()<{ id: string }[]>`select id from app.requests where campaign_id = ${campaignId}`)[0].id;
  });

  const status = async () => (await sql()<{ implementationStatus: string; needsReverification: boolean; riskFlags: string[] }[]>`select implementation_status, needs_reverification, risk_flags from app.requests where id = ${requestId}`)[0];
  const items = async () => sql()<{ id: string; key: string; state: string }[]>`
    select ci.id, ci.key, ci.state from app.checklist_items ci join app.requests r on r.current_revision_id = ci.revision_id where r.id = ${requestId} order by sort_order`;

  it("flags forwarding for verification with the client", async () => {
    expect((await status()).riskFlags).toContain("forwarding_requires_verification");
    expect((await items()).find((i) => i.key === "forwarding_verified_with_client")?.state).toBe("pending");
  });

  it("refuses to skip steps", async () => {
    await expect(transitionRequest(tech, requestId, "completed", null)).rejects.toBeInstanceOf(WorkflowError);
    await expect(transitionRequest(tech, requestId, "verified", null)).rejects.toBeInstanceOf(WorkflowError);
  });

  it("read-only staff can't move a request", async () => {
    await expect(transitionRequest(viewer, requestId, "ready_to_configure", null)).rejects.toThrow();
    expect((await status()).implementationStatus).toBe("awaiting_review");
  });

  it("clients can never set staff statuses", async () => {
    await expect(sql().begin(async (tx) => {
      await tx`select set_config('app.actor_type', 'client', true)`;
      await tx`update app.requests set implementation_status = 'ready_to_configure' where id = ${requestId}`;
    })).rejects.toThrow(/only staff/);
  });

  it("needs the configuration checklist before configured, and every item before verified", async () => {
    await transitionRequest(tech, requestId, "ready_to_configure", null);
    await assignRequest(tech, requestId, TECH_ID);
    expect((await status()).implementationStatus).toBe("assigned");
    await transitionRequest(tech, requestId, "configuration_in_progress", null);
    await expect(transitionRequest(tech, requestId, "configured", null)).rejects.toThrow(/Tick off/);
    for (const i of await items()) if (i.state === "pending" && i.key !== "configuration_verified") await setChecklistItem(tech, requestId, i.id, "done");
    await transitionRequest(tech, requestId, "configured", null);
    await expect(transitionRequest(tech, requestId, "verified", null)).rejects.toThrow(/before verifying/);
    const verify = (await items()).find((i) => i.key === "configuration_verified")!;
    await setChecklistItem(tech, requestId, verify.id, "done");
    await transitionRequest(tech, requestId, "verified", null);
    await transitionRequest(tech, requestId, "completed", null);
    expect((await status()).implementationStatus).toBe("completed");
    const history = await sql()<{ toStatus: string; actorId: string | null }[]>`select to_status, actor_id from app.status_history where request_id = ${requestId} and track = 'implementation' order by id`;
    expect(history.map((h) => h.toStatus)).toEqual(["awaiting_review", "ready_to_configure", "assigned", "configuration_in_progress", "configured", "verified", "completed"]);
    expect(history.slice(1).every((h) => h.actorId === TECH_ID)).toBe(true);
    const [email] = await sql()<{ n: number }[]>`select count(*)::int as n from app.email_outbox where request_id = ${requestId} and kind = 'completion_confirmation'`;
    expect(email.n).toBe(1);
  });

  it("reopening needs a reason", async () => {
    await expect(reopenRequest(tech, requestId, "")).rejects.toBeInstanceOf(WorkflowError);
  });

  it("a client amendment after completion goes back to review and must be verified again", async () => {
    const r = await submitRequest(session, draft({ forwardNumber: "0412 999 888" }), crypto.randomUUID(), meta);
    expect(r.ok).toBe(true);
    const s = await status();
    expect(s.implementationStatus).toBe("awaiting_review");
    expect(s.needsReverification).toBe(true);
    // The new revision has a fresh checklist — old verification no longer counts.
    expect((await items()).filter((i) => i.state === "done").length).toBe(0);
  });

  it("contact-only changes keep the technician's progress", async () => {
    const before = await status();
    const r = await submitRequest(session, draft({ forwardNumber: "0412 999 888", notes: "Please call after 9am." }), crypto.randomUUID(), meta);
    expect(r.ok).toBe(true);
    expect((await status()).implementationStatus).toBe(before.implementationStatus);
  });
});

describe("email outbox and scheduled jobs", () => {
  it("dedupes enqueued emails", async () => {
    const ids = await asStaff(admin, async (tx) => [
      await enqueueEmail(tx, { kind: "daily_summary", dedupeKey: "test:dedupe", to: "a@example.test", subject: "x", params: { lines: [] } }),
      await enqueueEmail(tx, { kind: "daily_summary", dedupeKey: "test:dedupe", to: "a@example.test", subject: "x", params: { lines: [] } }),
    ]);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBeNull();
  });

  it("concurrent outbox workers never process the same email twice", async () => {
    await asStaff(admin, async (tx) => {
      for (let i = 0; i < 10; i++) await enqueueEmail(tx, { kind: "daily_summary", dedupeKey: `test:concurrent:${i}`, to: "a@example.test", subject: "x", params: { lines: ["x"] } });
    });
    await Promise.all([processOutbox(10), processOutbox(10), processOutbox(10)]);
    const rows = await sql()<{ status: string; attempts: number }[]>`select status, attempts from app.email_outbox where dedupe_key like 'test:concurrent:%'`;
    expect(rows.length).toBe(10);
    expect(rows.every((r) => r.status === "not_configured" || r.status === "queued")).toBe(true);
    const [dupes] = await sql()<{ n: number }[]>`select count(*)::int as n from app.email_outbox where dedupe_key like 'test:concurrent:%' and attempts > 1`;
    expect(dupes.n).toBe(0);
  });

  it("overlapping scheduled runs are skipped, and runs are recorded", async () => {
    const [x, y] = await Promise.all([runTick("manual"), runTick("manual")]);
    expect([x.skipped, y.skipped].filter(Boolean).length).toBe(1);
    const again = await runTick("manual");
    expect(again.skipped).toBe(false);
    const runs = await sql()<{ status: string }[]>`select status from app.job_runs order by id desc limit 3`;
    expect(runs.map((r) => r.status)).toContain("skipped");
  });

  it("re-running jobs creates no duplicate reminders", async () => {
    await runTick("manual");
    await runTick("manual");
    const [d] = await sql()<{ n: number }[]>`select count(*)::int - count(distinct dedupe_key)::int as n from app.email_outbox where kind = 'reminder'`;
    expect(d.n).toBe(0);
  });
});
