import { asStaff, audit, getStaffState } from "@/lib/auth/staff";
import { toCsv } from "@/lib/csv";
import { json } from "@/lib/http";

/** Authenticated, audited export of the client directory (columns match the import format). */
export async function GET() {
  const state = await getStaffState();
  if (state.status !== "ok") return json({ error: "unauthorised" }, 401);
  const rows = await asStaff(state.staff, async (tx) => {
    const data = await tx<{ businessName: string; jurisdiction: string; timezone: string; maxoReference: string | null; contactName: string | null; contactEmail: string | null; contactPhone: string | null; holidayRegion: string | null; groups: string | null; isArchived: boolean }[]>`
      select cl.business_name, cl.jurisdiction, cl.timezone, cl.maxo_reference, ct.full_name as contact_name, ct.email as contact_email, ct.phone as contact_phone,
             cl.holiday_region, (select string_agg(g.name, '; ') from app.client_group_members m join app.client_groups g on g.id = m.group_id where m.client_id = cl.id) as groups, cl.is_archived
        from app.clients cl
        left join lateral (select full_name, email, phone from app.client_contacts c where c.client_id = cl.id order by is_primary desc, created_at limit 1) ct on true
       order by cl.business_name`;
    await audit(tx, "export.clients", { type: "export" }, `Exported ${data.length} client(s) to CSV`);
    return data;
  });
  const csv = toCsv([
    ["business_name", "state", "timezone", "maxo_reference", "contact_name", "contact_email", "contact_phone", "region", "group", "archived"],
    ...rows.map((r) => [r.businessName, r.jurisdiction, r.timezone, r.maxoReference, r.contactName, r.contactEmail, r.contactPhone, r.holidayRegion, r.groups, r.isArchived ? "yes" : "no"]),
  ]);
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="clients-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "private, no-store" },
  });
}
