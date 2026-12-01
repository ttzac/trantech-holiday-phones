import { isAdmin } from "@/lib/auth";
import { listClients, listRequests } from "@/lib/store";
import { importClients, login, logout, revoke, rotate, status } from "./actions";
export const dynamic = "force-dynamic";
const base = () => process.env.BASE_URL || "http://localhost:3000";

export default async function Admin({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  if (!(await isAdmin())) return <><div className="top"><div className="in"><div className="brand">TranTech Computers</div><h1>Staff sign in</h1></div></div>
    <main><div className="card"><form action={login}><label>Password</label><input type="password" name="password" required autoFocus />
    {e && <p className="err">{e === "locked" ? "Too many attempts. Try later." : "Incorrect password."}</p>}<p><button className="big">Sign in</button></p></form></div></main></>;
  const [clients, requests] = await Promise.all([listClients(), listRequests()]);
  const byId = new Map(clients.map((c) => [c.id, c]));
  const responded = new Set(requests.map((r) => r.clientId));
  const latest = new Map<string, (typeof requests)[number]>(); for (const r of requests) if (!latest.has(r.clientId)) latest.set(r.clientId, r);
  const active = clients.filter((c) => !c.revoked);
  const waiting = active.filter((c) => !responded.has(c.id)).length;
  const todo = [...latest.values()].filter((r) => r.status !== "done").length;
  const pill = (s: string) => s === "done" ? "pill ok" : s === "in-progress" ? "pill warn" : "pill err";
  return <><div className="top wide"><div className="in bar"><div><div className="brand">TranTech Computers</div><h1>Holiday phone requests</h1></div>
      <form action={logout}><button className="sec" style={{ color: "#fff", borderColor: "rgba(255,255,255,.5)" }}>Sign out</button></form></div></div>
    <main className="wide">
      <div className="stats"><div className="stat"><b>{active.length}</b><span>Clients</span></div><div className="stat"><b>{responded.size}</b><span>Responded</span></div>
        <div className="stat"><b>{waiting}</b><span>Still waiting</span></div><div className="stat"><b>{todo}</b><span>To do in Maxo</span></div>
        <a className="stat" href="/admin/export" style={{ textDecoration: "none", color: "inherit" }}><b>↓</b><span>Download CSV</span></a></div>
      <div className="card"><h2>Requests</h2><p className="sub">Latest submission per client.</p><div className="tw"><table><thead><tr><th>Client</th><th>Dates</th><th>Message</th><th>After hours</th><th>Status</th></tr></thead><tbody>
        {[...latest.values()].map((r) => <tr key={r.id}><td><b>{byId.get(r.clientId)?.name}</b><br />{r.payload.contactName} · {r.payload.contactPhone}<br /><small>{r.payload.numbers}</small><br /><small>{new Date(r.submittedAt).toLocaleString("en-AU")}</small></td>
          <td>{r.payload.periods.map((p, i) => <div key={i}><span className={`tag ${p.type}`}>{p.type}</span> {p.from} → {p.to}{p.hours ? ` (${p.hours})` : ""}</div>)}</td>
          <td>{r.payload.useStandard ? <i>Standard message</i> : r.payload.greeting}{r.payload.notes && <><br /><small>Notes: {r.payload.notes}</small></>}</td>
          <td>{r.payload.afterHours}{r.payload.divertNumber && ` → ${r.payload.divertNumber}`}</td>
          <td><span className={pill(r.status)}>{r.status}</span><form action={status} style={{ marginTop: 6 }}><input type="hidden" name="id" value={r.id} /><select name="s" defaultValue={r.status}><option value="new">New</option><option value="in-progress">In progress</option><option value="done">Done in Maxo</option></select> <button className="sec" style={{ marginTop: 6 }}>Set</button></form></td></tr>)}
        {!latest.size && <tr><td colSpan={5} className="mut">No submissions yet.</td></tr>}</tbody></table></div></div>
      <div className="card"><h2>Add clients</h2><form action={importClients}><label>One per line: <code>Company name, contact email</code></label><textarea name="csv" rows={5} /><p><button>Generate links</button></p></form></div>
      <div className="card"><h2>Client links</h2><p className="sub">Email each client their own link. Treat links like passwords — rotate if one is forwarded by mistake.</p><div className="tw"><table><thead><tr><th>Client</th><th>Link</th><th /></tr></thead><tbody>
        {clients.map((c) => <tr key={c.id}><td><b>{c.name}</b><br /><small>{c.email}</small><br />{responded.has(c.id) ? <span className="pill ok">responded</span> : <span className="pill warn">waiting</span>}{c.revoked && <span className="pill err">revoked</span>}</td>
          <td>{c.revoked ? "—" : <code>{base()}/r/{c.token}</code>}</td>
          <td style={{ whiteSpace: "nowrap" }}><form action={rotate} style={{ display: "inline" }}><input type="hidden" name="id" value={c.id} /><button className="sec">Rotate</button></form> <form action={revoke} style={{ display: "inline" }}><input type="hidden" name="id" value={c.id} /><button className="sec">Revoke</button></form></td></tr>)}</tbody></table></div></div>
    </main></>;
}
