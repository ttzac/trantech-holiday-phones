"use client";
import { useActionState, useState } from "react";
import { submit, type State } from "./actions";

export default function Form({ token, company }: { token: string; company: string }) {
  const [state, action, pending] = useActionState<State, FormData>(submit.bind(null, token), {});
  const [after, setAfter] = useState("voicemail");
  const [std, setStd] = useState(true);
  if (state.ok) return <div className="card"><h2 className="ok">Thank you — request received</h2><p>TranTech will set this up before your closure date and confirm by email. You can reopen this link to send a change.</p></div>;
  return (
    <form action={action}>
      <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden />
      <div className="card"><h2>1. Who we should contact</h2>
        <div className="row"><div><label>Your name</label><input name="contactName" required maxLength={80} /></div>
        <div><label>Phone</label><input name="contactPhone" required maxLength={30} inputMode="tel" /></div></div>
        <label>Which phone number(s) / site(s)? <small>e.g. main line 07 4900 0000, Mackay + Sarina</small></label>
        <input name="numbers" required maxLength={300} /></div>
      <div className="card"><h2>2. Closure and reduced-hours dates</h2>
        {[0, 1, 2].map((i) => (
          <div key={i} className="row3" style={{ marginBottom: 10 }}>
            <div><label>{i ? `Period ${i + 1} (optional)` : "Period 1"}</label><select name={`p${i}type`}><option value="closed">Closed</option><option value="reduced">Reduced hours</option></select></div>
            <div><label>First day</label><input type="date" name={`p${i}from`} required={i === 0} /></div>
            <div><label>Back on <small>(last day of closure)</small></label><input type="date" name={`p${i}to`} required={i === 0} /></div>
            <div style={{ gridColumn: "1/-1" }}><input name={`p${i}hours`} placeholder="Reduced hours only, e.g. 8am–12pm" maxLength={80} /></div>
          </div>))}
      </div>
      <div className="card"><h2>3. Message callers hear</h2>
        <label style={{ display: "flex", gap: 8, fontWeight: 400 }}><input type="checkbox" name="useStandard" checked={std} onChange={(e) => setStd(e.target.checked)} style={{ width: "auto" }} />
          Use TranTech's standard message: "Thank you for calling {company}. Our office is closed for the Christmas break and will reopen on [date]. Please leave a message."</label>
        {!std && <><label>Your own wording</label><textarea name="greeting" maxLength={800} required /></>}
        <label>After-hours behaviour during closure</label>
        <select name="afterHours" value={after} onChange={(e) => setAfter(e.target.value)}>
          <option value="voicemail">Play message, then take voicemail</option><option value="message-only">Play message only</option><option value="divert">Divert to an emergency / mobile number</option></select>
        {after === "divert" && <><label>Divert number</label><input name="divertNumber" inputMode="tel" required maxLength={20} /></>}
        <label>Anything else? <small>(optional)</small></label><textarea name="notes" maxLength={800} /></div>
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button disabled={pending}>{pending ? "Sending…" : "Send request"}</button>
    </form>);
}
