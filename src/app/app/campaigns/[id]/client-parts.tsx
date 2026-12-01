"use client";

import { Link2, MoreHorizontal } from "lucide-react";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { buttonClass, cx, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { addClientsAction, participantAction, type ActionState } from "../actions";

export function ParticipantMenu({ campaignId, participantId, invitationId, excluded, canRemind, live }: { campaignId: string; participantId: string; invitationId: string | null; excluded: boolean; canRemind: boolean; live: boolean }) {
  const [state, action, pending] = useActionState(participantAction, undefined);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state?.link) {
      navigator.clipboard.writeText(state.link).then(
        () => setCopied(true),
        () => setCopied(false),
      );
    }
  }, [state]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const item = (op: string, label: string, extra?: Record<string, string>, danger?: boolean) => (
    <form action={action} onSubmit={() => setOpen(false)}>
      <input type="hidden" name="id" value={campaignId} />
      <input type="hidden" name="participantId" value={participantId} />
      <input type="hidden" name="invitationId" value={invitationId ?? ""} />
      <input type="hidden" name="op" value={op} />
      {extra && Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button type="submit" role="menuitem" className={cx("block w-full rounded-[6px] px-3 py-2 text-left text-[13px] hover:bg-sunken", danger ? "text-danger" : "text-ink")}>
        {label}
      </button>
    </form>
  );

  return (
    <div className="relative flex items-center justify-end gap-1" ref={ref}>
      {live && invitationId && (
        <form action={action}>
          <input type="hidden" name="id" value={campaignId} />
          <input type="hidden" name="invitationId" value={invitationId} />
          <input type="hidden" name="op" value="copy" />
          <button type="submit" disabled={pending} className={buttonClass("ghost", "sm", "h-7 px-2 text-[12px]")} title="Copy this client's personal link">
            <Link2 size={14} aria-hidden /> {copied ? "Copied" : "Copy link"}
          </button>
        </form>
      )}
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={buttonClass("ghost", "sm", "h-7 w-7 px-0")} aria-label="More actions">
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-8 z-20 w-56 rounded-[var(--radius-card)] border border-line bg-surface p-1 shadow-[var(--shadow-overlay)] animate-fade">
          {invitationId && live && canRemind && item("remind", "Send a reminder now")}
          {invitationId && live && item("rotate", "Issue new link and email it", { send: "1" })}
          {invitationId && live && item("rotate", "Issue new link (don't email)")}
          {invitationId && live && item("revoke", "Revoke link", undefined, true)}
          {excluded ? item("include", "Include in campaign") : item("exclude", "Remove from campaign", undefined, true)}
        </div>
      )}
      {(state?.error || state?.message || (state?.link && !copied)) && (
        <div className="absolute right-0 top-8 z-10 w-72 rounded-[var(--radius-card)] border border-line bg-surface p-3 text-[12px] shadow-[var(--shadow-overlay)]" role="status">
          {state.error && <p className="text-danger">{state.error}</p>}
          {state.message && <p className="text-success">{state.message}</p>}
          {state.link && !copied && (
            <>
              <p className="mb-1 text-muted">Copy this link:</p>
              <input readOnly value={state.link} className="control h-8 min-h-8 py-1 font-mono text-[11px]" onFocus={(e) => e.currentTarget.select()} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function AddClients({ campaignId, clients, groups }: { campaignId: string; clients: { id: string; businessName: string; jurisdiction: string; hasEmail: boolean; groupIds: string[] }[]; groups: { id: string; name: string }[] }) {
  const [state, action] = useActionState(addClientsAction, undefined as ActionState);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [state2, setState2] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const shown = useMemo(
    () => clients.filter((c) => (!q || c.businessName.toLowerCase().includes(q.toLowerCase())) && (!group || c.groupIds.includes(group)) && (!state2 || c.jurisdiction === state2)),
    [clients, q, group, state2],
  );
  // Clear the selection once a submission succeeds (adjusting state during render, not in an effect).
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    if (state?.ok) setSelected(new Set());
  }
  if (clients.length === 0) return <p className="text-[13px] text-muted">Every active client is already in this campaign.</p>;
  const allShown = shown.length > 0 && shown.every((c) => selected.has(c.id));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={campaignId} />
      <div className="flex flex-wrap gap-2">
        <input aria-label="Search clients" placeholder="Search clients" value={q} onChange={(e) => setQ(e.target.value)} className="control h-8 min-h-8 w-48 py-1 text-[13px]" />
        <select aria-label="State" value={state2} onChange={(e) => setState2(e.target.value)} className="control h-8 min-h-8 w-28 py-0 text-[13px]">
          <option value="">All states</option>
          {["QLD", "NSW", "ACT", "VIC", "TAS", "SA", "NT", "WA"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        {groups.length > 0 && (
          <select aria-label="Group" value={group} onChange={(e) => setGroup(e.target.value)} className="control h-8 min-h-8 w-40 py-0 text-[13px]">
            <option value="">All groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="max-h-72 overflow-y-auto rounded-[var(--radius-card)] border border-line">
        <label className="flex items-center gap-3 border-b border-line bg-sunken px-3 py-2 text-[12px] font-medium text-muted">
          <input
            type="checkbox"
            checked={allShown}
            onChange={(e) =>
              setSelected((s) => {
                const n = new Set(s);
                for (const c of shown) {
                  if (e.target.checked) n.add(c.id);
                  else n.delete(c.id);
                }
                return n;
              })
            }
          />
          Select all shown ({shown.length})
        </label>
        {shown.map((c) => (
          <label key={c.id} className="flex items-center gap-3 border-b border-line px-3 py-2 text-[13px] last:border-b-0 hover:bg-[#fafbfd]">
            <input
              type="checkbox"
              name="clientIds"
              value={c.id}
              checked={selected.has(c.id)}
              onChange={(e) =>
                setSelected((s) => {
                  const n = new Set(s);
                  if (e.target.checked) n.add(c.id);
                  else n.delete(c.id);
                  return n;
                })
              }
            />
            <span className="flex-1 text-ink">{c.businessName}</span>
            <span className="text-[12px] text-muted">{c.jurisdiction}</span>
            {!c.hasEmail && <span className="text-[12px] text-warning">No email</span>}
          </label>
        ))}
      </div>
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      {state?.message && <Notice tone="success">{state.message}</Notice>}
      <SubmitButton variant="secondary" pendingLabel="Adding…">
        Add {selected.size || ""} selected
      </SubmitButton>
    </form>
  );
}

export function CampaignAction({ action, campaignId, label, value, variant = "secondary", confirm }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; campaignId: string; label: string; value?: string; variant?: "primary" | "secondary" | "danger"; confirm?: string }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} onSubmit={(e) => confirm && !window.confirm(confirm) && e.preventDefault()} className="relative">
      <input type="hidden" name="id" value={campaignId} />
      {value && <input type="hidden" name="action" value={value} />}
      <SubmitButton variant={variant} size="sm" pendingLabel="Working…">
        {label}
      </SubmitButton>
      {(state?.error || state?.message) && (
        <p role="status" className={cx("absolute right-0 top-10 z-10 w-72 rounded-[var(--radius-card)] border border-line bg-surface p-3 text-[12px] shadow-[var(--shadow-overlay)]", state.error ? "text-danger" : "text-success")}>
          {state.error ?? state.message}
        </p>
      )}
    </form>
  );
}
