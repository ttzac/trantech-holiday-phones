import "server-only";
import { asStaff, audit, can, PermissionError, type Staff } from "../auth/staff";
import { draftSchema, emptyDraft, type Draft, type ValidationIssue } from "../portal/schema";
import type { HolidayOption, TradingDay } from "../portal/presets";
import { sniffAudio, GREETING_AUDIO_MAX_BYTES } from "../portal/audio";
import { addDays, todayIn } from "../time";
import { isEmptyPlan, planDiffers, validateOwnHours, validateOwnPlan, type OwnHoursRow } from "./own-hours-logic";

/**
 * TranTech's own hours and holiday arrangements (staff only). The draft has the same shape as a
 * client's request so the same calendar and dialogs serve both. "Saved" is a revision; "applied" is
 * only what a technician recorded as configured in Maxo by hand. This app never changes the phone system.
 */

const requireOperate = (staff: Staff) => {
  if (!can(staff, "operate")) throw new PermissionError("You don't have permission to do that.");
};

const parseDraft = (raw: unknown): Draft => {
  const p = draftSchema.safeParse(raw ?? {});
  return p.success ? p.data : emptyDraft();
};

export type OwnRevision = { revisionNumber: number; savedAt: string; savedByName: string | null; note: string | null };

export type OwnPlanState = {
  draft: Draft;
  version: number;
  timezone: string;
  companyName: string;
  jurisdiction: string;
  applied: { revision: number; at: string | null; byName: string | null } | null;
  /** The latest saved revision (the draft's baseline) and the one recorded as applied, with their contents. */
  latest: (OwnRevision & { draft: Draft }) | null;
  appliedRevision: (OwnRevision & { draft: Draft }) | null;
  hours: TradingDay[];
  holidays: HolidayOption[];
  templates: { id: string; name: string; callOption: string; body: string; isDefault: boolean }[];
  canEdit: boolean;
  today: string;
};

type RevRow = { revisionNumber: number; payload: unknown; savedAt: Date; savedByName: string | null; note: string | null };
const toRevision = (r: RevRow): OwnRevision & { draft: Draft } => ({ revisionNumber: r.revisionNumber, savedAt: r.savedAt.toISOString(), savedByName: r.savedByName, note: r.note, draft: parseDraft(r.payload) });

export async function getOwnPlan(staff: Staff): Promise<OwnPlanState> {
  return asStaff(staff, async (tx) => {
    const [settings] = await tx<{ defaultTimezone: string; defaultJurisdiction: string; companyName: string }[]>`
      select default_timezone, default_jurisdiction, company_name from app.settings where id = 1`;
    const [plan] = await tx<{ draft: unknown; draftVersion: number; appliedRevision: number | null; appliedAt: Date | null; appliedByName: string | null }[]>`
      select p.draft, p.draft_version, p.applied_revision, p.applied_at, s.full_name as applied_by_name
        from app.own_plan p left join app.staff_profiles s on s.id = p.applied_by where p.id = 1`;
    const revs = await tx<RevRow[]>`
      select r.revision_number, r.payload, r.saved_at, s.full_name as saved_by_name, r.note
        from app.own_plan_revisions r left join app.staff_profiles s on s.id = r.saved_by
       where r.revision_number = (select max(revision_number) from app.own_plan_revisions)
          or r.revision_number = ${plan.appliedRevision ?? -1}`;
    const hours = await tx<TradingDay[]>`select weekday, is_closed, opens::text, closes::text from app.own_hours order by weekday`;
    const today = todayIn(settings.defaultTimezone);
    const holidays = await tx<HolidayOption[]>`
      select distinct h.id, h.name, h.holiday_date, h.regional_note, h.part_day_start::text, h.is_substitute
        from app.holidays h
       where not h.is_hidden and h.jurisdiction = ${settings.defaultJurisdiction}::app.jurisdiction
         and h.holiday_date between ${addDays(today, -62)}::date and ${addDays(today, 548)}::date
       order by h.holiday_date, h.name`;
    const templates = await tx<{ id: string; name: string; callOption: string; body: string; isDefault: boolean }[]>`
      select id, name, call_option, body, is_default from app.greeting_templates where is_active order by sort_order, name`;
    const sorted = [...revs].sort((a, b) => b.revisionNumber - a.revisionNumber);
    const latest = sorted[0] ? toRevision(sorted[0]) : null;
    const appliedRow = plan.appliedRevision != null ? revs.find((r) => r.revisionNumber === plan.appliedRevision) : undefined;
    return {
      draft: parseDraft(plan.draft),
      version: plan.draftVersion,
      timezone: settings.defaultTimezone,
      companyName: settings.companyName,
      jurisdiction: settings.defaultJurisdiction,
      applied: plan.appliedRevision != null ? { revision: plan.appliedRevision, at: plan.appliedAt?.toISOString() ?? null, byName: plan.appliedByName } : null,
      latest,
      appliedRevision: appliedRow ? toRevision(appliedRow) : null,
      hours,
      holidays,
      templates,
      canEdit: can(staff, "operate"),
      today,
    };
  });
}

export type SaveOwnDraftResult = { ok: true; version: number } | { ok: false; reason: "invalid" } | { ok: false; reason: "conflict"; version: number; draft: Draft };

/** Autosave of the working draft. Same optimistic concurrency as the client portal. Never creates a revision. */
export async function saveOwnDraft(staff: Staff, input: unknown, baseVersion: number): Promise<SaveOwnDraftResult> {
  requireOperate(staff);
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  return asStaff(staff, async (tx) => {
    const [cur] = await tx<{ draftVersion: number; draft: unknown }[]>`select draft_version, draft from app.own_plan where id = 1 for update`;
    if (cur.draftVersion !== baseVersion) return { ok: false as const, reason: "conflict" as const, version: cur.draftVersion, draft: parseDraft(cur.draft) };
    const [row] = await tx<{ draftVersion: number }[]>`
      update app.own_plan set draft = ${tx.json(parsed.data as never)}, draft_version = draft_version + 1, updated_by = ${staff.id}, updated_at = now()
       where id = 1 returning draft_version`;
    return { ok: true as const, version: row.draftVersion };
  });
}

export type PublishResult =
  | { ok: true; revisionNumber: number; version: number }
  | { ok: false; reason: "invalid"; issues: ValidationIssue[] }
  | { ok: false; reason: "unchanged" }
  | { ok: false; reason: "conflict"; version: number; draft: Draft };

/**
 * Saves the arrangements: stores the given draft and, if it differs from the latest revision and passes
 * validation, records a new revision (who and when). Nothing here says anything is applied.
 */
export async function publishOwnPlan(staff: Staff, input: unknown, baseVersion: number, note: string | null): Promise<PublishResult> {
  requireOperate(staff);
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid", issues: [{ step: 1, path: "", message: "Some details could not be read." }] };
  return asStaff(staff, async (tx) => {
    const [cur] = await tx<{ draftVersion: number; draft: unknown }[]>`select draft_version, draft from app.own_plan where id = 1 for update`;
    if (cur.draftVersion !== baseVersion) return { ok: false as const, reason: "conflict" as const, version: cur.draftVersion, draft: parseDraft(cur.draft) };
    const [settings] = await tx<{ defaultTimezone: string }[]>`select default_timezone from app.settings where id = 1`;
    const draft = parsed.data;
    const issues = validateOwnPlan(draft, settings.defaultTimezone);
    if (issues.length) return { ok: false as const, reason: "invalid" as const, issues };
    const [last] = await tx<{ revisionNumber: number; payload: unknown }[]>`
      select revision_number, payload from app.own_plan_revisions order by revision_number desc limit 1`;
    if (last ? !planDiffers(parseDraft(last.payload), draft) : isEmptyPlan(draft)) return { ok: false as const, reason: "unchanged" as const };
    const number = (last?.revisionNumber ?? 0) + 1;
    const [row] = await tx<{ draftVersion: number }[]>`
      update app.own_plan set draft = ${tx.json(draft as never)}, draft_version = draft_version + 1, updated_by = ${staff.id}, updated_at = now()
       where id = 1 returning draft_version`;
    await tx`
      insert into app.own_plan_revisions (revision_number, payload, note, saved_by)
      values (${number}, ${tx.json(draft as never)}, ${note?.trim().slice(0, 500) || null}, ${staff.id})`;
    await audit(tx, "own_plan.saved", { type: "own_plan", id: null }, `Saved TranTech's own arrangements (revision ${number})`, { revision: number, arrangements: draft.periods.length });
    return { ok: true as const, revisionNumber: number, version: row.draftVersion };
  });
}

/** Records that a technician has configured this saved revision in Maxo by hand. The only source of "Applied in Maxo". */
export async function markOwnPlanApplied(staff: Staff, revisionNumber: number): Promise<{ ok: true } | { ok: false; reason: "missing" | "older" }> {
  requireOperate(staff);
  return asStaff(staff, async (tx) => {
    const [plan] = await tx<{ appliedRevision: number | null }[]>`select applied_revision from app.own_plan where id = 1 for update`;
    const [rev] = await tx<{ revisionNumber: number }[]>`select revision_number from app.own_plan_revisions where revision_number = ${revisionNumber}`;
    if (!rev) return { ok: false as const, reason: "missing" as const };
    if (plan.appliedRevision != null && plan.appliedRevision >= revisionNumber) return { ok: false as const, reason: "older" as const };
    await tx`update app.own_plan set applied_revision = ${revisionNumber}, applied_by = ${staff.id}, applied_at = now() where id = 1`;
    await audit(tx, "own_plan.applied", { type: "own_plan", id: null }, `Recorded TranTech's own arrangements revision ${revisionNumber} as applied in Maxo`, { revision: revisionNumber });
    return { ok: true as const };
  });
}

export async function listOwnRevisions(staff: Staff): Promise<(OwnRevision & { arrangements: number })[]> {
  return asStaff(staff, async (tx) => {
    const rows = await tx<RevRow[]>`
      select r.revision_number, r.payload, r.saved_at, s.full_name as saved_by_name, r.note
        from app.own_plan_revisions r left join app.staff_profiles s on s.id = r.saved_by
       order by r.revision_number desc limit 100`;
    return rows.map((r) => {
      const v = toRevision(r);
      return { revisionNumber: v.revisionNumber, savedAt: v.savedAt, savedByName: v.savedByName, note: v.note, arrangements: v.draft.periods.length };
    });
  });
}

export async function getOwnRevision(staff: Staff, revisionNumber: number): Promise<(OwnRevision & { draft: Draft }) | null> {
  return asStaff(staff, async (tx) => {
    const [r] = await tx<RevRow[]>`
      select r.revision_number, r.payload, r.saved_at, s.full_name as saved_by_name, r.note
        from app.own_plan_revisions r left join app.staff_profiles s on s.id = r.saved_by where r.revision_number = ${revisionNumber}`;
    return r ? toRevision(r) : null;
  });
}

export async function getOwnHours(staff: Staff): Promise<TradingDay[]> {
  return asStaff(staff, (tx) => tx<TradingDay[]>`select weekday, is_closed, opens::text, closes::text from app.own_hours order by weekday`);
}

/**
 * Saves the weekly hours. A day with times or "closed" is stored; a day left unset is cleared (an explicit
 * choice in the dialog, recorded in the audit log). Nothing is guessed.
 */
export async function saveOwnHours(staff: Staff, rows: OwnHoursRow[]): Promise<{ ok: true } | { ok: false; errors: Record<number, string> }> {
  requireOperate(staff);
  const configured = rows.filter((r) => r.isClosed || r.opens || r.closes);
  const errors = validateOwnHours(configured);
  if (Object.keys(errors).length) return { ok: false, errors };
  const unset = rows.filter((r) => !r.isClosed && !r.opens && !r.closes).map((r) => r.weekday).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  return asStaff(staff, async (tx) => {
    for (const r of configured) {
      await tx`
        insert into app.own_hours (weekday, is_closed, opens, closes, updated_by)
        values (${r.weekday}, ${r.isClosed}, ${r.isClosed ? null : r.opens}::time, ${r.isClosed ? null : r.closes}::time, ${staff.id})
        on conflict (weekday) do update set is_closed = excluded.is_closed, opens = excluded.opens, closes = excluded.closes, updated_by = excluded.updated_by, updated_at = now()`;
    }
    if (unset.length) await tx`delete from app.own_hours where weekday = any(${unset}::smallint[])`;
    await audit(tx, "own_hours.updated", { type: "own_hours", id: null }, "Updated TranTech's normal opening hours", { configuredDays: configured.length, clearedDays: unset.length });
    return { ok: true as const };
  });
}

export type StoreOwnAudioResult = { ok: true; audio: { id: string; bytes: number; contentType: string; durationMs: number | null; source: "recorded" | "uploaded"; name: string } } | { ok: false; reason: "empty" | "too_large" | "unsupported" };

export async function storeOwnGreetingAudio(staff: Staff, input: { data: Uint8Array; durationMs: number | null; source: "recorded" | "uploaded"; name: string }): Promise<StoreOwnAudioResult> {
  requireOperate(staff);
  if (input.data.byteLength === 0) return { ok: false, reason: "empty" };
  if (input.data.byteLength > GREETING_AUDIO_MAX_BYTES) return { ok: false, reason: "too_large" };
  const contentType = sniffAudio(input.data);
  if (!contentType) return { ok: false, reason: "unsupported" };
  const durationMs = input.durationMs !== null && Number.isFinite(input.durationMs) ? Math.max(0, Math.min(600_000, Math.round(input.durationMs))) : null;
  const name = Array.from(input.name).filter((c) => c.charCodeAt(0) >= 32).join("").slice(0, 200);
  return asStaff(staff, async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into app.own_greeting_audio (content_type, byte_size, duration_ms, source, original_name, data, created_by)
      values (${contentType}, ${input.data.byteLength}, ${durationMs}, ${input.source}, ${name || null}, ${Buffer.from(input.data)}, ${staff.id})
      returning id`;
    await audit(tx, "own_greeting_audio.uploaded", { type: "own_greeting_audio", id: row.id }, "Added an audio greeting for TranTech's own arrangements");
    return { ok: true as const, audio: { id: row.id, bytes: input.data.byteLength, contentType, durationMs, source: input.source, name } };
  });
}

/** Staff-only playback; one audit entry per listen. */
export async function readOwnGreetingAudio(staff: Staff, id: string, auditListen: boolean) {
  return asStaff(staff, async (tx) => {
    const [a] = await tx<{ contentType: string; data: Buffer }[]>`select content_type, data from app.own_greeting_audio where id = ${id}`;
    if (a && auditListen) await audit(tx, "own_greeting_audio.play", { type: "own_greeting_audio", id }, "Played TranTech's own audio greeting");
    return a ?? null;
  });
}
