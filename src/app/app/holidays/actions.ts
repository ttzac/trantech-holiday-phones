"use server";

import { zodFail, type FormState } from "@/lib/forms";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { asStaff, assertStaff, audit, PermissionError } from "@/lib/auth/staff";
import { logError } from "@/lib/http";
import { isValidDate } from "@/lib/time";

export type ActionState = FormState;

const schema = z.object({
  jurisdictions: z.array(z.enum(["QLD", "NSW", "ACT", "VIC", "TAS", "SA", "NT", "WA"])).min(1, "Choose at least one state"),
  holidayDate: z.string().refine(isValidDate, "Enter a valid date"),
  name: z.string().trim().min(2, "Enter a name").max(120),
  regionalNote: z.string().trim().max(200).transform((v) => v || null),
  partDayStart: z.string().regex(/^(\d{2}:\d{2})?$/).transform((v) => v || null),
  sourceName: z.string().trim().max(200).transform((v) => v || "Added by TranTech staff"),
  sourceUrl: z.string().trim().url().startsWith("https://", "Use an https:// link").or(z.literal("")).transform((v) => v || null),
  notes: z.string().max(1000).default(""),
  /** The state tab the person was looking at, so the page can return to it. */
  from: z.string().optional(),
});

export async function addHolidayAction(_: ActionState, form: FormData): Promise<ActionState> {
  const p = schema.safeParse({ ...Object.fromEntries(form), jurisdictions: form.getAll("jurisdictions") });
  if (!p.success) return zodFail(p.error);
  try {
    const staff = await assertStaff("operate");
    const d = p.data;
    const added: { id: string; jurisdiction: string }[] = [];
    await asStaff(staff, async (tx) => {
      for (const j of d.jurisdictions) {
        const rows = await tx<{ id: string }[]>`
          insert into app.holidays (jurisdiction, holiday_date, name, regional_note, part_day_start, part_day_end, source_name, source_url, retrieved_at, verification_status, verified_by, notes)
          values (${j}, ${d.holidayDate}, ${d.name}, ${d.regionalNote}, ${d.partDayStart}, ${d.partDayStart ? "23:59:59" : null},
                  ${d.sourceName}, ${d.sourceUrl}, now(), 'staff_override', ${staff.id}, ${d.notes})
          on conflict (jurisdiction, holiday_date, name) do nothing
          returning id`;
        if (rows[0]) added.push({ id: rows[0].id, jurisdiction: j });
      }
      if (added.length) await audit(tx, "holiday.added", { type: "holiday" }, `Added ${d.name} on ${d.holidayDate} (${added.map((a) => a.jurisdiction).join(", ")})`, { source: d.sourceName });
    });
    // Never say "added" when nothing was: the same holiday on the same date already exists.
    if (added.length === 0) return { error: `${d.name} is already on the list for ${d.jurisdictions.join(", ")} on that date.`, fieldErrors: { name: "Already on the list for that date" } };
    const view = added.find((a) => a.jurisdiction === d.from) ?? added[0];
    revalidatePath("/app/holidays");
    const skipped = d.jurisdictions.filter((j) => !added.some((a) => a.jurisdiction === j));
    return {
      ok: true,
      message: `Added for ${added.map((a) => a.jurisdiction).join(", ")}.${skipped.length ? ` Already on the list for ${skipped.join(", ")}.` : ""}`,
      link: `/app/holidays?year=${d.holidayDate.slice(0, 4)}&state=${view.jurisdiction}&added=1#h-${view.id}`,
    };
  } catch (e) {
    if (e instanceof PermissionError) return { error: e.message };
    logError("holiday.add", e);
    return { error: "Couldn't save the holiday." };
  }
}

export async function toggleHolidayAction(form: FormData) {
  const staff = await assertStaff("operate");
  const id = z.string().uuid().parse(form.get("id"));
  const op = String(form.get("op"));
  await asStaff(staff, async (tx) => {
    const [h] = await tx<{ name: string; holidayDate: string; jurisdiction: string }[]>`
      update app.holidays set
        is_hidden = case when ${op} = 'hide' then true when ${op} = 'show' then false else is_hidden end,
        verification_status = case when ${op} = 'verify' then 'verified' else verification_status end,
        verified_by = case when ${op} = 'verify' then ${staff.id}::uuid else verified_by end
      where id = ${id} returning name, holiday_date, jurisdiction`;
    if (h) await audit(tx, `holiday.${op === "verify" ? "verified" : op === "hide" ? "hidden" : "shown"}`, { type: "holiday", id }, `${op} ${h.name} ${h.holidayDate} (${h.jurisdiction})`);
  });
  revalidatePath("/app/holidays");
}
