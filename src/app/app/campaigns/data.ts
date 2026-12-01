import "server-only";
import { asStaff, type Staff } from "@/lib/auth/staff";

export async function campaignFormData(staff: Staff) {
  return asStaff(staff, async (tx) => {
    const holidays = await tx<{ id: string; name: string; holidayDate: string; jurisdiction: string; regionalNote: string | null }[]>`
      select id, name, holiday_date, jurisdiction, regional_note from app.holidays
       where not is_hidden and holiday_date between current_date - 60 and current_date + 800 order by holiday_date, name, jurisdiction`;
    const templates = await tx<{ id: string; name: string }[]>`select id, name from app.greeting_templates where is_active order by sort_order, name`;
    const [settings] = await tx<{ defaultResponseDays: number; invitationExpiryDays: number; reminderIntervalDays: number; maxReminders: number }[]>`
      select default_response_days, invitation_expiry_days, reminder_interval_days, max_reminders from app.settings where id = 1`;
    return { holidays, templates, settings };
  });
}
