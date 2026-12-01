import { isAdmin } from "@/lib/auth";
import { listClients, listRequests } from "@/lib/store";
import { importClients, login, logout, revoke, rotate, status } from "./actions";
export const dynamic = "force-dynamic";
const base = () => process.env.BASE_URL || "http://localhost:3000";

export default async function Admin({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  if (!(await isAdmin())) return <main><div className="card"><h1>Staff login</h1>
    <form action={login}><label>Password</label><input type="password" name="password" required autoFocus />
    {e && <p className="err">{e === "locked" ? "Too many attempts. Try later." : "Incorrect password."}</p>}<p><button>Sign in</button></p></form></div></main>;
  const [clients, requests] = await Promise.all([listClients(), listRequests()]);
  const byId = new Map(clients.map((c) => [c.id, c]));
  const responded = new Set(requests.map((r) => r.clientId));
  const latest = new Map<string, (typeof requests)[number]>(); for (const r of requests) if (!latest.has(r.clientId)) latest.set(r.clientId, r);
  return <main className="wide">
    <div style={{ display: "flex", justifyContent: "space-between" }}><h1>Holiday phone requests</h1><form action={logout}><button className="sec">Sign out</button></form></div>
    <p className="mut">{responded.size} of {clients.filter((c) => !c.revoked).length} clients responded · <a href="/admin/export">Download CSV</a></p>
    <div className="card"><h2>Requests (latest per client)</h2><table><thead><tr><th>Client</th><th>Closed / reduced</th><th>Message</th><th>After hours</th><th>Status</th></tr></thead><tbody>
      {[...latest.values()].map((r) => <tr key={r.id}><td><b>{byId.get(r.clientId)?.name}</b><br />{r.payload.contactName}<br />{r.payload.contactPhone}<br /><small>{r.payload.numbers}</small><br /><small>{new Date(r.submittedAt).toLocaleString("en-AU")}</small></td>
        <td>{r.payload.periods.map((p, i) => <div key={i}>{p.type}: {p.from} → {p.to}{p.hours ? ` (${p.hours})` : ""}</div>)}</td>
        <td>{r.payload.useStandard ? <i>Standard message</i> : r.payload.greeting}{r.payload.notes && <><br /><small>Notes: {r.payload.notes}</small></>}</td>
        <td>{r.payload.afterHours}{r.payload.divertNumber && ` → ${r.payload.divertNumber}`}</td>
        <td><form action={status}><input type="hidden" name="id" value={r.id} /><select name="s" defaultValue={r.status}><option value="new">New</option><option value="in-progress">In progress</option><option value="done">Done in Maxo</option></select> <button className="sec">Set</button></form></td></tr>)}
      {!latest.size && <tr><td colSpan={5} className="mut">No submissions yet.</td></tr>}</tbody></table></div>
    <div className="card"><h2>Add clients</h2><form action={importClients}><label>One per line: <code>Company name, contact email</code></label><textarea name="csv" rows={5} /><p><button>Generate links</button></p></form></div>
    <div className="card"><h2>Client links</h2><p className="mut">Email each client their own link. Treat links like passwords — rotate if one is forwarded by mistake.</p><table><thead><tr><th>Client</th><th>Link</th><th /></tr></thead><tbody>
      {clients.map((c) => <tr key={c.id}><td>{c.name}<br /><small>{c.email}</small><br />{responded.has(c.id) ? <span className="pill ok">responded</span> : <span className="pill">waiting</span>}{c.revoked && <span className="pill err">revoked</span>}</td>
        <td>{c.revoked ? "—" : <code>{base()}/r/{c.token}</code>}</td>
        <td><form action={rotate}><input type="hidden" name="id" value={c.id} /><button className="sec">Rotate</button></form> <form action={revoke}><input type="hidden" name="id" value={c.id} /><button className="sec">Revoke</button></form></td></tr>)}</tbody></table></div>
  </main>;
}
