import { isAdmin } from "@/lib/auth";
import { listClients, listRequests } from "@/lib/store";
const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
export async function GET() {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const [clients, requests] = await Promise.all([listClients(), listRequests()]);
  const byId = new Map(clients.map((c) => [c.id, c])); const seen = new Set<string>();
  const rows = [["Client", "Contact", "Phone", "Numbers", "Periods", "Message", "After hours", "Divert", "Notes", "Status", "Submitted"].join(",")];
  for (const r of requests) { if (seen.has(r.clientId)) continue; seen.add(r.clientId); const p = r.payload;
    rows.push([byId.get(r.clientId)?.name, p.contactName, p.contactPhone, p.numbers, p.periods.map((x) => `${x.type} ${x.from}..${x.to} ${x.hours ?? ""}`).join(" | "),
      p.useStandard ? "STANDARD" : p.greeting, p.afterHours, p.divertNumber, p.notes, r.status, r.submittedAt].map(q).join(",")); }
  return new Response(rows.join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=holiday-requests.csv" } });
}
