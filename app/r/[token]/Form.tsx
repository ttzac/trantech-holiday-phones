"use client";
import { useActionState, useState } from "react";
import { submit, type State } from "./actions";

const fmt = (d: string) => d ? new Date(d + "T12:00:00").toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" }) : "[date]";
const nextDay = (d: string) => { if (!d) return ""; const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); };

export default function Form({ token, company }: { token: string; company: string }) {
  const [state, action, pending] = useActionState<State, FormData>(submit.bind(null, token), {});
  const [after, setAfter] = useState("voicemail");
  const [std, setStd] = useState(true);
  const [count, setCount] = useState(1);
  const [d, setD] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setD((p) => ({ ...p, [k]: v }));
  const preset = (f: string, t: string) => setD((p) => ({ ...p, p0from: f, p0to: t }));
  if (state.ok) return <div className="card done"><div className="tick">✓</div><h2>Request received</h2>
    <p className="sub" style={{ margin: "8px auto 0", maxWidth: 420 }}>Thanks! TranTech will set up your Christmas message and automatic time switching before you close, and confirm by email. Need a change? Just reopen this link.</p></div>;
  const reopen = fmt(nextDay(d.p0to));
  return (
    <form action={action}>
      <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden />
      <div className="card"><div className="step"><b>1</b><h2>Who should we contact?</h2></div><p className="sub">In case we have a question about your setup.</p>
        <div className="row"><div><label>Your name</label><input name="contactName" required maxLength={80} autoComplete="name" /></div>
        <div><label>Best phone number</label><input name="contactPhone" required maxLength={30} inputMode="tel" autoComplete="tel" /></div></div>
        <label>Which phone number(s) or sites does this cover?</label>
        <input name="numbers" required maxLength={300} placeholder="e.g. Main line 07 4900 0000 – Mackay and Sarina offices" /></div>

      <div className="card"><div className="step"><b>2</b><h2>When are you closed?</h2></div><p className="sub">Pick your first and last day closed — we switch the phones automatically.</p>
        <div className="chips"><button type="button" className="chip" onClick={() => preset("2026-12-24", "2027-01-03")}>24 Dec – 3 Jan</button><button type="button" className="chip" onClick={() => preset("2026-12-25", "2027-01-01")}>25 Dec – 1 Jan</button><button type="button" className="chip" onClick={() => preset("2026-12-23", "2027-01-10")}>23 Dec – 10 Jan</button></div>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="period">
            <div className="seg" style={{ marginBottom: 6 }}>
              <label className="opt"><input type="radio" name={`p${i}type`} value="closed" defaultChecked />Closed</label>
              <label className="opt"><input type="radio" name={`p${i}type`} value="reduced" />Reduced hours</label></div>
            <div className="row"><div><label>First day</label><input type="date" name={`p${i}from`} required={i === 0} value={d[`p${i}from`] ?? ""} onChange={(e) => set(`p${i}from`, e.target.value)} /></div>
              <div><label>Last day</label><input type="date" name={`p${i}to`} required={i === 0} min={d[`p${i}from`]} value={d[`p${i}to`] ?? ""} onChange={(e) => set(`p${i}to`, e.target.value)} /></div></div>
            <input name={`p${i}hours`} placeholder="Reduced hours only — e.g. open 8am to 12pm" maxLength={80} style={{ marginTop: 10 }} />
          </div>))}
        {count < 3 && <button type="button" className="link" onClick={() => setCount(count + 1)}>+ Add another period (e.g. half-day on Christmas Eve)</button>}
      </div>

      <div className="card"><div className="step"><b>3</b><h2>What should callers hear?</h2></div>
        <div className="seg" style={{ marginTop: 12 }}>
          <label className="opt"><input type="radio" checked={std} onChange={() => setStd(true)} /><span>Standard message<small>Quick and professional</small></span></label>
          <label className="opt"><input type="radio" checked={!std} onChange={() => setStd(false)} /><span>My own wording<small>Write your greeting</small></span></label></div>
        {std && <input type="hidden" name="useStandard" value="on" />}
        {std ? <div className="preview"><small>Callers will hear</small>“Thank you for calling {company}. Our office is closed for the Christmas break and will reopen on {reopen}. Please leave a message and we’ll return your call.”</div>
          : <><label>Your greeting</label><textarea name="greeting" maxLength={800} required placeholder="Thank you for calling… our office reopens on…" /></>}
        <label>During the closure…</label>
        <div className="seg">
          {[["voicemail", "Message, then voicemail", "Callers can leave a message"], ["message-only", "Message only", "No voicemail"], ["divert", "Divert calls", "To an emergency / mobile"]].map(([v, t, s]) =>
            <label className="opt" key={v}><input type="radio" name="afterHours" value={v} checked={after === v} onChange={() => setAfter(v)} /><span>{t}<small>{s}</small></span></label>)}</div>
        {after === "divert" && <><label>Divert to which number?</label><input name="divertNumber" inputMode="tel" required maxLength={20} placeholder="0400 000 000" /></>}
        <label>Anything else we should know? <small>(optional)</small></label><textarea name="notes" maxLength={800} /></div>

      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button className="big" disabled={pending}>{pending ? "Sending…" : "Send my request"}</button>
      <p className="mut" style={{ textAlign: "center", fontSize: ".85rem" }}>Secure link made just for {company}.</p>
    </form>);
}
