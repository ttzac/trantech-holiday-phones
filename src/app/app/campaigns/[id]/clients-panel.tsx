"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, ChevronRight, Check, Link2, Mail, RefreshCw, RotateCcw, Search, Send, ShieldOff, UserMinus, UserPlus, ExternalLink } from "lucide-react";
import { startTransition, useActionState, useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Panel } from "@/components/ui/panel";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Tone } from "@/lib/labels";
import { cx } from "@/utils/cx";
import { participantAction } from "../actions";

type Badge = { label: string; tone: Tone };

export interface ClientRow {
  participantId: string;
  clientId: string;
  name: string;
  jurisdiction: string;
  excluded: boolean;
  contactName: string | null;
  contactEmail: string | null;
  invitation: Badge | null;
  /** "Opened 8 Dec 2026, 12:39 pm", "Sent …", etc., already formatted on the server. */
  invitationNote: string;
  response: Badge | null;
  openAsNormal: boolean;
  setup: (Badge & { requestId: string }) | null;
  invitationId: string | null;
  /** The invitation can be copied, rotated or revoked. */
  live: boolean;
  canRemind: boolean;
  responded: boolean;
  needsAttention: boolean;
  remindersSent: number;
}

type Filter = "all" | "waiting" | "responded" | "attention";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "waiting", label: "Waiting" },
  { id: "responded", label: "Responded" },
  { id: "attention", label: "Needs attention" },
];

function matches(r: ClientRow, q: string, f: Filter) {
  if (f === "waiting" && (r.responded || r.excluded)) return false;
  if (f === "responded" && !r.responded) return false;
  if (f === "attention" && !r.needsAttention) return false;
  if (!q) return true;
  const hay = `${r.name} ${r.contactName ?? ""} ${r.contactEmail ?? ""} ${r.jurisdiction}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}

export function ClientsPanel({ campaignId, rows, canOperate }: { campaignId: string; rows: ClientRow[]; canOperate: boolean }) {
  const reduce = useReducedMotion();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const shown = useMemo(() => rows.filter((r) => matches(r, q.trim(), filter)), [rows, q, filter]);
  const active = rows.find((r) => r.participantId === activeId) ?? null;
  const counts = useMemo(
    () => ({ waiting: rows.filter((r) => !r.responded && !r.excluded).length, responded: rows.filter((r) => r.responded).length, attention: rows.filter((r) => r.needsAttention).length }),
    [rows],
  );

  return (
    <Panel title="Clients" description={`${rows.filter((r) => !r.excluded).length} in this campaign`} flush>
      <div className="flex flex-col gap-item border-b border-line-subtle px-5 py-4 sm:flex-row sm:items-center">
        <Input aria-label="Search clients in this campaign" placeholder="Search by name, contact or email" icon={<Search aria-hidden />} value={q} onChange={setQ} className="min-w-0 flex-1" />
        <SegmentedControl
          aria-label="Filter clients"
          size="sm"
          value={filter}
          onChange={(id) => setFilter(id as Filter)}
          options={FILTERS.map((f) => ({ id: f.id, label: f.id === "attention" && counts.attention ? `${f.label} · ${counts.attention}` : f.id === "waiting" ? `${f.label} · ${counts.waiting}` : f.id === "responded" ? `${f.label} · ${counts.responded}` : f.label }))}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No clients yet" description={`Add clients from the panel ${canOperate ? "alongside" : ""}.`} />
      ) : shown.length === 0 ? (
        <EmptyState
          title="No clients match"
          description="Try a different search or filter."
          actions={
            <Button
              variant="secondary"
              size="sm"
              onPress={() => {
                setQ("");
                setFilter("all");
              }}
            >
              Clear search
            </Button>
          }
        />
      ) : (
        <ul className="p-2">
          <AnimatePresence initial={false}>
            {shown.map((r, i) => (
              <motion.li
                key={r.participantId}
                layout={reduce ? false : "position"}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: reduce ? 0 : 0.22, delay: reduce ? 0 : Math.min(i, 8) * 0.025, ease: [0.32, 0.72, 0, 1] }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveId(r.participantId);
                    setOpen(true);
                  }}
                  className={cx(
                    "group flex w-full items-center gap-3 rounded-md px-3 py-3 text-left outline-none transition-colors hover:bg-subtle focus-visible:shadow-focus",
                    r.excluded && "opacity-60",
                  )}
                >
                  <Avatar name={r.name} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-base font-medium text-fg">{r.name}</span>
                      <span className="text-sm text-fg-muted">{r.jurisdiction}</span>
                    </span>
                    <span className="block truncate text-sm text-fg-muted">
                      {r.excluded ? "Removed from campaign" : r.contactEmail ? `${r.contactName ? `${r.contactName} · ` : ""}${r.contactEmail}` : <span className="text-warning-text">No contact email — copy link to share</span>}
                    </span>
                  </span>
                  <span className="hidden flex-col items-end gap-1 md:flex">
                    <span className="flex flex-wrap justify-end gap-1.5">
                      {r.invitation && <StatusBadge tone={r.invitation.tone}>{r.invitation.label}</StatusBadge>}
                      {r.response ? <StatusBadge tone={r.response.tone}>{r.response.label}</StatusBadge> : !r.excluded && <StatusBadge tone="neutral">Not started</StatusBadge>}
                      {r.setup && <StatusBadge tone={r.setup.tone}>{r.setup.label}</StatusBadge>}
                    </span>
                    {r.invitationNote && <span className="text-sm text-fg-muted">{r.invitationNote}</span>}
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-fg-disabled transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-fg" />
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      <Modal
        variant="drawer"
        isOpen={open}
        onOpenChange={setOpen}
        title={active?.name ?? "Client"}
        description={active ? `${active.jurisdiction} · ${active.excluded ? "Removed from campaign" : "In this campaign"}` : undefined}
      >
        {active && <ClientDetail key={active.participantId} campaignId={campaignId} r={active} canOperate={canOperate} />}
      </Modal>
    </Panel>
  );
}

type Op = { key: string; op: string; label: string; icon: ReactNode; extra?: Record<string, string>; variant?: "secondary" | "danger-soft"; confirm?: string };

function ClientDetail({ campaignId, r, canOperate }: { campaignId: string; r: ClientRow; canOperate: boolean }) {
  const [state, action, pending] = useActionState(participantAction, undefined);
  const [copied, setCopied] = useState(false);
  const [lastOp, setLastOp] = useState<string | null>(null);

  useEffect(() => {
    if (state?.link) navigator.clipboard.writeText(state.link).then(() => setCopied(true), () => setCopied(false));
  }, [state]);

  function run(o: { op: string; key: string; extra?: Record<string, string>; confirm?: string }) {
    if (o.confirm && !window.confirm(o.confirm)) return;
    const fd = new FormData();
    fd.set("id", campaignId);
    fd.set("participantId", r.participantId);
    fd.set("invitationId", r.invitationId ?? "");
    fd.set("op", o.op);
    for (const [k, v] of Object.entries(o.extra ?? {})) fd.set(k, v);
    setLastOp(o.key);
    setCopied(false);
    startTransition(() => action(fd));
  }

  const ops: Op[] = [];
  if (r.invitationId && r.live && r.canRemind) ops.push({ key: "remind", op: "remind", label: "Send a reminder now", icon: <Send aria-hidden /> });
  if (r.invitationId && r.live) {
    ops.push({ key: "rotate-send", op: "rotate", label: "New link, email it", icon: <Mail aria-hidden />, extra: { send: "1" }, confirm: "Issue a new link and email it? The old link stops working." });
    ops.push({ key: "rotate", op: "rotate", label: "New link, don't email", icon: <RefreshCw aria-hidden />, confirm: "Issue a new link without emailing it? The old link stops working." });
    ops.push({ key: "revoke", op: "revoke", label: "Revoke link", icon: <ShieldOff aria-hidden />, variant: "danger-soft", confirm: "Revoke this client's link? It stops working permanently." });
  }
  const last: Op = r.excluded
    ? { key: "include", op: "include", label: "Include in campaign", icon: <UserPlus aria-hidden /> }
    : { key: "exclude", op: "exclude", label: "Remove from campaign", icon: <UserMinus aria-hidden />, variant: "danger-soft", confirm: `Remove ${r.name} from this campaign?` };

  const details = [
    { label: "Contact", value: r.contactEmail ? `${r.contactName ? `${r.contactName} · ` : ""}${r.contactEmail}` : "No contact email" },
    { label: "Invitation", value: r.invitation ? <StatusBadge tone={r.invitation.tone}>{r.invitation.label}</StatusBadge> : "Not issued yet" },
    ...(r.invitationNote ? [{ label: "Activity", value: `${r.invitationNote}${r.remindersSent ? ` · ${r.remindersSent} reminder${r.remindersSent === 1 ? "" : "s"}` : ""}` }] : []),
    { label: "Response", value: r.response ? <StatusBadge tone={r.response.tone}>{r.response.label}</StatusBadge> : "Not started" },
    ...(r.openAsNormal ? [{ label: "Holiday plan", value: "Open as normal" }] : []),
    { label: "Setup", value: r.setup ? <StatusBadge tone={r.setup.tone}>{r.setup.label}</StatusBadge> : "—" },
  ];

  return (
    <div className="flex flex-col gap-group">
      <div className="flex items-center gap-3">
        <Avatar name={r.name} size="xl" />
        <div className="min-w-0">
          <div className="truncate text-lg font-semibold text-fg">{r.name}</div>
          <div className="truncate text-base text-fg-muted">{r.contactEmail ?? "No contact email"}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <ButtonLink href={`/app/clients/${r.clientId}`} variant="secondary" size="sm" leadingIcon={<ExternalLink aria-hidden />}>
          Open client
        </ButtonLink>
        {r.setup && (
          <ButtonLink href={`/app/requests/${r.setup.requestId}`} variant="secondary" size="sm" leadingIcon={<ExternalLink aria-hidden />}>
            Open request
          </ButtonLink>
        )}
      </div>

      <DescriptionList className="grid-cols-[110px_1fr]" items={details} />

      {canOperate && (
        <section aria-label="Actions" className="flex flex-col gap-item">
          <h3 className="text-label text-fg-muted">Actions</h3>
          {r.invitationId && r.live && (
            <Button variant="primary" isPending={pending && lastOp === "copy"} leadingIcon={copied ? <Check aria-hidden /> : <Link2 aria-hidden />} onPress={() => run({ key: "copy", op: "copy" })}>
              {copied ? "Link copied" : "Copy personal link"}
            </Button>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ops.map((o) => (
              <Button key={o.key} variant={o.variant ?? "secondary"} size="sm" isDisabled={pending} isPending={pending && lastOp === o.key} leadingIcon={o.icon} onPress={() => run(o)}>
                {o.label}
              </Button>
            ))}
            <Button variant={last.variant ?? "secondary"} size="sm" isDisabled={pending} isPending={pending && lastOp === last.key} leadingIcon={last.icon} onPress={() => run(last)}>
              {last.label}
            </Button>
          </div>
          {!r.invitationId && !r.excluded && (
            <p className="flex items-center gap-1.5 text-sm text-fg-muted">
              <RotateCcw aria-hidden className="size-3.5" /> Links are issued when the campaign launches.
            </p>
          )}
        </section>
      )}

      <div role="status" className="flex flex-col gap-2">
        {state?.error && (
          <Alert tone="error" size="sm" title={state.error} />
        )}
        {state?.message && <Alert tone="success" size="sm" title={state.message} />}
        {state?.link && !copied && (
          <>
            <p className="flex items-center gap-1.5 text-sm text-fg-muted">
              <AlertTriangle aria-hidden className="size-3.5" /> Couldn&rsquo;t copy automatically. Copy this link:
            </p>
            <Input aria-label="Personal link" isReadOnly value={state.link} inputClassName="h-8 font-mono text-sm" />
          </>
        )}
      </div>
    </div>
  );
}
