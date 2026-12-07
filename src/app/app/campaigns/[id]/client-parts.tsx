"use client";

import { Link2, MoreHorizontal, Search, Trash2 } from "lucide-react";
import { startTransition, useActionState, useEffect, useMemo, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Menu, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { SubmitButton } from "@/components/ui/submit-button";
import { cx } from "@/utils/cx";
import { addClientsAction, deleteCampaignAction, participantAction, type ActionState } from "../actions";

type MenuOp = { key: string; op: string; label: string; extra?: Record<string, string>; danger?: boolean };

export function ParticipantMenu({ campaignId, participantId, invitationId, excluded, canRemind, live }: { campaignId: string; participantId: string; invitationId: string | null; excluded: boolean; canRemind: boolean; live: boolean }) {
  const [state, action, pending] = useActionState(participantAction, undefined);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (state?.link) {
      navigator.clipboard.writeText(state.link).then(
        () => setCopied(true),
        () => setCopied(false),
      );
    }
  }, [state]);

  const ops: MenuOp[] = [];
  if (invitationId && live && canRemind) ops.push({ key: "remind", op: "remind", label: "Send a reminder now" });
  if (invitationId && live) {
    ops.push({ key: "rotate-send", op: "rotate", label: "Issue new link and email it", extra: { send: "1" } });
    ops.push({ key: "rotate", op: "rotate", label: "Issue new link (don't email)" });
    ops.push({ key: "revoke", op: "revoke", label: "Revoke link", danger: true });
  }
  const last: MenuOp = excluded ? { key: "include", op: "include", label: "Include in campaign" } : { key: "exclude", op: "exclude", label: "Remove from campaign", danger: true };

  function run(key: string | number) {
    const found = [...ops, last].find((o) => o.key === key);
    if (!found) return;
    const fd = new FormData();
    fd.set("id", campaignId);
    fd.set("participantId", participantId);
    fd.set("invitationId", invitationId ?? "");
    fd.set("op", found.op);
    for (const [k, v] of Object.entries(found.extra ?? {})) fd.set(k, v);
    startTransition(() => action(fd));
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center justify-end gap-1">
        {live && invitationId && (
          <form action={action}>
            <input type="hidden" name="id" value={campaignId} />
            <input type="hidden" name="invitationId" value={invitationId} />
            <input type="hidden" name="op" value="copy" />
            <Button type="submit" variant="ghost" size="2xs" isDisabled={pending} leadingIcon={<Link2 aria-hidden />}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </form>
        )}
        <MenuTrigger>
          <Button variant="ghost" size="2xs" iconOnly aria-label="More actions">
            <MoreHorizontal aria-hidden />
          </Button>
          <Menu onAction={run} className="w-56">
            {ops.map((o) => (
              <MenuItem key={o.key} id={o.key} danger={o.danger}>
                {o.label}
              </MenuItem>
            ))}
            {ops.length > 0 && <MenuSeparator />}
            <MenuItem id={last.key} danger={last.danger}>
              {last.label}
            </MenuItem>
          </Menu>
        </MenuTrigger>
      </div>
      {(state?.error || state?.message || (state?.link && !copied)) && (
        <div className="w-64 space-y-2 text-right text-sm" role="status">
          {state.error && <p className="text-error-text">{state.error}</p>}
          {state.message && <p className="text-success-text">{state.message}</p>}
          {state.link && !copied && (
            <>
              <p className="text-fg-muted">Copy this link:</p>
              <Input aria-label="Personal link" isReadOnly value={state.link} inputClassName="h-8 font-mono text-sm" />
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
  if (clients.length === 0) return <p className="text-base text-fg-secondary">Every active client is already in this campaign.</p>;
  const shownSelected = shown.filter((c) => selected.has(c.id)).length;
  const allShown = shown.length > 0 && shownSelected === shown.length;
  return (
    <form action={action} className="flex flex-col gap-item">
      <input type="hidden" name="id" value={campaignId} />
      <div className="space-y-2">
        <Input aria-label="Search clients" placeholder="Search clients" icon={<Search aria-hidden />} value={q} onChange={setQ} />
        <div className="flex flex-wrap gap-2">
          <Select aria-label="State" size="sm" className="w-32" value={state2} onChange={setState2} options={[{ value: "", label: "All states" }, ...["QLD", "NSW", "ACT", "VIC", "TAS", "SA", "NT", "WA"].map((s) => ({ value: s, label: s }))]} />
          {groups.length > 0 && (
            <Select aria-label="Group" size="sm" className="w-44" value={group} onChange={setGroup} options={[{ value: "", label: "All groups" }, ...groups.map((g) => ({ value: g.id, label: g.name }))]} />
          )}
        </div>
      </div>
      <div className="max-h-72 overflow-y-auto border-y border-line-subtle">
        <div className="sticky top-0 z-10 border-b border-line bg-subtle px-3 py-2">
          <Checkbox
            isSelected={allShown}
            isIndeterminate={shownSelected > 0 && !allShown}
            onChange={(on) =>
              setSelected((s) => {
                const n = new Set(s);
                for (const c of shown) {
                  if (on) n.add(c.id);
                  else n.delete(c.id);
                }
                return n;
              })
            }
            className="text-sm text-fg-muted"
          >
            Select all shown ({shown.length})
          </Checkbox>
        </div>
        {shown.map((c) => (
          <div key={c.id} className="border-b border-line-subtle px-3 py-2 last:border-b-0 hover:bg-subtle">
            <Checkbox
              name="clientIds"
              value={c.id}
              isSelected={selected.has(c.id)}
              onChange={(on) =>
                setSelected((s) => {
                  const n = new Set(s);
                  if (on) n.add(c.id);
                  else n.delete(c.id);
                  return n;
                })
              }
              className="w-full"
            >
              <span className="flex flex-1 items-center gap-2">
                <span className="flex-1 text-fg">{c.businessName}</span>
                <span className="text-sm text-fg-muted">{c.jurisdiction}</span>
                {!c.hasEmail && <span className="text-sm text-warning-text">No email</span>}
              </span>
            </Checkbox>
          </div>
        ))}
      </div>
      {state?.error && <Alert tone="error" size="sm" title={state.error} />}
      {state?.message && <Alert tone="success" size="sm" title={state.message} />}
      <SubmitButton variant="secondary" pendingLabel="Adding…">
        Add {selected.size || ""} selected
      </SubmitButton>
    </form>
  );
}

/**
 * Admin-only permanent delete, with the campaign name typed to confirm. Campaigns that clients have
 * already responded to can't be deleted (the server and database refuse too); the dialog says so.
 */
export function DeleteCampaign({ campaignId, name, clients, sentInvitations, hasRequests }: { campaignId: string; name: string; clients: number; sentInvitations: number; hasRequests: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [state, action, pending] = useActionState(deleteCampaignAction, undefined);
  const matches = typed.trim() === name.trim();

  function submit() {
    if (!matches || pending) return;
    const fd = new FormData();
    fd.set("id", campaignId);
    fd.set("confirmName", typed);
    startTransition(() => action(fd));
  }

  return (
    <>
      <Button variant="danger-soft" size="sm" leadingIcon={<Trash2 aria-hidden />} onPress={() => setOpen(true)}>
        Delete
      </Button>
      <Modal
        isOpen={open}
        onOpenChange={(o) => {
          if (pending) return;
          if (!o) setTyped("");
          setOpen(o);
        }}
        isKeyboardDismissDisabled={pending}
        title={hasRequests ? "This campaign can't be deleted" : "Delete this campaign?"}
        footer={(close) =>
          hasRequests ? (
            <Button variant="secondary" onPress={close}>
              Close
            </Button>
          ) : (
            <>
              <Button variant="secondary" onPress={close} isDisabled={pending}>
                Cancel
              </Button>
              <Button variant="danger" isPending={pending} isDisabled={!matches} onPress={submit}>
                Delete campaign
              </Button>
            </>
          )
        }
      >
        {hasRequests ? (
          <p className="text-base text-fg-secondary">Clients have already responded to this campaign, and their requests are kept as a permanent record. Close the campaign and archive it instead.</p>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <p className="text-base text-fg-secondary">
              This permanently deletes <strong className="font-medium text-fg">{name}</strong>
              {clients > 0 ? `, its ${clients} client${clients === 1 ? "" : "s"} and their personal links` : ""}. It can&rsquo;t be undone. The activity log keeps a record.
            </p>
            {sentInvitations > 0 && (
              <Alert tone="warning" size="sm" title={`${sentInvitations} invitation${sentInvitations === 1 ? " has" : "s have"} already been sent`}>
                Those links will stop working. Clients who open one will be told it is no longer valid.
              </Alert>
            )}
            <Input label={`Type “${name}” to confirm`} value={typed} onChange={setTyped} autoComplete="off" autoFocus isDisabled={pending} />
            {state?.error && <Alert tone="error" size="sm" title={state.error} />}
          </form>
        )}
      </Modal>
    </>
  );
}

export function CampaignAction({ action, campaignId, label, value, variant = "secondary", confirm }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; campaignId: string; label: string; value?: string; variant?: Extract<ButtonVariant, "primary" | "secondary" | "danger">; confirm?: string }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} onSubmit={(e) => confirm && !window.confirm(confirm) && e.preventDefault()} className="relative">
      <input type="hidden" name="id" value={campaignId} />
      {value && <input type="hidden" name="action" value={value} />}
      <SubmitButton variant={variant} size="sm" pendingLabel="Working…">
        {label}
      </SubmitButton>
      {(state?.error || state?.message) && (
        <p role="status" className={cx("absolute right-0 top-11 z-20 w-72 rounded-md bg-surface p-3 text-sm shadow-popover", state.error ? "text-error-text" : "text-success-text")}>
          {state.error ?? state.message}
        </p>
      )}
    </form>
  );
}
