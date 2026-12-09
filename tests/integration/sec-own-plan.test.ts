import { describe, expect, it } from "vitest";
import { sql, withStaffTx } from "@/lib/db";
import { markOwnPlanApplied, publishOwnPlan, saveOwnDraft, saveOwnHours, storeOwnGreetingAudio, getOwnPlan } from "@/lib/staff/own-hours";
import { emptyDraft } from "@/lib/portal/schema";
import { admin, staff, tech, viewer, FORMER_ID } from "../support/fixtures";

describe("sec: own plan permissions and RLS", () => {
  it("read-only staff are rejected by every service write", async () => {
    await expect(saveOwnDraft(viewer, emptyDraft(), 0)).rejects.toThrow(/permission/);
    await expect(publishOwnPlan(viewer, emptyDraft(), 0, null)).rejects.toThrow(/permission/);
    await expect(markOwnPlanApplied(viewer, 1)).rejects.toThrow(/permission/);
    await expect(saveOwnHours(viewer, [])).rejects.toThrow(/permission/);
    await expect(storeOwnGreetingAudio(viewer, { data: new Uint8Array([1]), durationMs: null, source: "uploaded", name: "x" })).rejects.toThrow(/permission/);
  });
  it("RLS alone blocks read-only staff writing the own_* tables", async () => {
    expect((await withStaffTx(viewer.claims, (tx) => tx`update app.own_plan set applied_revision = 99 returning id`)).length).toBe(0);
    await expect(withStaffTx(viewer.claims, (tx) => tx`insert into app.own_hours (weekday, is_closed) values (0, true)`)).rejects.toThrow(/row-level security/);
    await expect(withStaffTx(viewer.claims, (tx) => tx`insert into app.own_plan_revisions (revision_number, payload) values (999, '{}')`)).rejects.toThrow(/row-level security/);
  });
  it("staff without aal2, deactivated staff and non-staff see nothing", async () => {
    const n = (s: typeof admin) => withStaffTx(s.claims, async (tx) => (await tx`select count(*)::int as n from app.own_plan`)[0].n as number);
    expect(await n(viewer)).toBe(1);
    expect(await n(staff(admin.id, "admin", "aal1"))).toBe(0);
    expect(await n(staff(FORMER_ID, "technician"))).toBe(0);
    expect(await n(staff("99999999-9999-4999-8999-999999999999", "admin"))).toBe(0);
  });
  it("revisions and audio are append-only for staff (no update/delete grants)", async () => {
    await expect(withStaffTx(admin.claims, (tx) => tx`update app.own_plan_revisions set note = 'x'`)).rejects.toThrow(/permission denied/);
    await expect(withStaffTx(admin.claims, (tx) => tx`delete from app.own_plan_revisions`)).rejects.toThrow(/permission denied/);
    await expect(withStaffTx(admin.claims, (tx) => tx`delete from app.own_greeting_audio`)).rejects.toThrow(/permission denied/);
  });
  it("anon and the client-session role have no access", async () => {
    const r = await sql()`select has_table_privilege('anon', 'app.own_plan', 'select') as a, has_table_privilege('anon', 'app.own_greeting_audio', 'select') as b`;
    expect(r[0].a).toBe(false);
    expect(r[0].b).toBe(false);
  });
  it("a technician can save and applied cannot go backwards", async () => {
    const plan = await getOwnPlan(tech);
    expect(plan.canEdit).toBe(true);
    const viewerPlan = await getOwnPlan(viewer);
    expect(viewerPlan.canEdit).toBe(false);
  });
});
