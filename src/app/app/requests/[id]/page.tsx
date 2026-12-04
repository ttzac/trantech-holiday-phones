import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check, ChevronLeft, Minus, TriangleAlert } from "lucide-react";
import { RequestSummary } from "@/components/portal/summary";
import { ActionForm } from "@/components/staff/action-form";
import { SmartTabs, type SmartTab } from "@/components/staff/smart-tabs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { can, requireStaff } from "@/lib/auth/staff";
import { EMAIL_STATUS, IMPLEMENTATION_STATUS, INVITATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { checkForwardingNumber } from "@/lib/phone";
import { availableTransitions, configurationBrief, getRequest } from "@/lib/staff/requests";
import { formatInstant } from "@/lib/time";
import { cx } from "@/utils/cx";
import { assignAction, cancelAction, checklistAction, clarifyAction, detailsAction, followUpAction, noteAction, reopenAction, restoreTaskAction, transitionAction } from "../actions";

export const metadata: Metadata = { title: "Request" };

const closedStates = ["completed", "cancelled", "no_change_required"];
const configuringStates = ["ready_to_configure", "assigned", "configuration_in_progress", "configured", "verified"];

export default async function RequestPage({ params, searchParams }: PageProps<"/app/requests/[id]">) {
  const { id } = await params;
  const { tab: tabParam } = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const staff = await requireStaff();
  const data = await getRequest(staff, id);
  if (!data) notFound();
  const { request: r, draft, current, checklist } = data;
  const tz = r.timezone;
  const operate = can(staff, "operate");
  const impl = IMPLEMENTATION_STATUS[r.implementationStatus];
  const resp = RESPONSE_STATUS[r.responseStatus];
  const transitions = availableTransitions(r.implementationStatus);
  const brief = configurationBrief(data);
  const forward = draft?.callOption === "forward" ? checkForwardingNumber(draft.forwardNumber) : null;
  const pending = checklist.filter((c) => c.state === "pending").length;
  const isClosed = closedStates.includes(r.implementationStatus);
  const assignee = data.staffList.find((s) => s.id === r.assignedTo)?.fullName;

  const history = [
    ...data.history.map((h) => ({
      key: `h${h.id}`,
      at: h.createdAt,
      label: h.track === "response" ? RESPONSE_STATUS[h.toStatus]?.label : IMPLEMENTATION_STATUS[h.toStatus]?.label,
      actor: h.actorType === "staff" ? h.actorName : h.actorType === "client" ? "Client" : "System",
      reason: h.reason,
    })),
    ...data.revisions.map((rv) => ({
      key: `r${rv.id}`,
      at: rv.submittedAt,
      label: `Revision ${rv.revisionNumber} received${rv.revisionNumber > 1 && !rv.isMaterialChange ? " (contact details only)" : ""}`,
      actor: rv.submittedBy === "staff" ? "Staff" : "Client",
      reason: null as string | null,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const meta: { label: string; value: string }[] = [
    { label: "Closure", value: r.closureStartsAt ? `${formatInstant(r.closureStartsAt, tz)} → ${r.closureEndsAt ? formatInstant(r.closureEndsAt, tz) : "?"}` : "No closure" },
    {
      label: "Invitation",
      value: data.invitation ? `${INVITATION_STATUS[data.invitation.status]?.label}${data.invitation.firstInteractionAt ? " · opened" : data.invitation.passiveAccessCount ? " · previewed" : ""}` : "None live",
    },
    ...(assignee ? [{ label: "Technician", value: assignee }] : []),
  ];

  /* ── Request: what was asked, plus the people-facing controls ── */
  const requestTab = (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-6">
        {r.clarificationMessage && (
          <Alert tone="info" title="Waiting on the client">
            <p className="whitespace-pre-line">{r.clarificationMessage}</p>
          </Alert>
        )}
        {!draft ? (
          <Panel flush>
            <EmptyState
              title={r.responseStatus === "in_progress" ? "The client is filling this in" : "No response yet"}
              description={r.draftUpdatedAt ? `Draft last saved ${formatInstant(r.draftUpdatedAt, tz)}. Drafts aren't shown to staff until submitted.` : "The client hasn't started their request."}
            />
          </Panel>
        ) : (
          <Panel title="What the client asked for" description={current ? `Submitted ${formatInstant(current.submittedAt, tz)}` : undefined}>
            <RequestSummary draft={draft} ctx={{ timezone: tz, locations: data.locations, phoneSystems: data.phoneSystems }} audioSrc={draft.greetingAudio ? `/api/export/greeting-audio/${draft.greetingAudio.id}` : undefined} />
          </Panel>
        )}
      </div>

      <div className="flex flex-col gap-6">
        {operate && draft && !isClosed && (
          <Panel title="Assigned technician">
            <ActionForm action={assignAction} className="flex items-center gap-2">
              <input type="hidden" name="id" value={r.id} />
              <Select
                aria-label="Technician"
                name="assignee"
                className="flex-1"
                defaultValue={r.assignedTo ?? ""}
                options={[{ value: "", label: "Unassigned" }, ...data.staffList.map((s) => ({ value: s.id, label: s.fullName + (s.id === staff.id ? " (me)" : "") }))]}
              />
              <SubmitButton variant="secondary" pendingLabel="…">
                Save
              </SubmitButton>
            </ActionForm>
          </Panel>
        )}

        {operate && draft && ["submitted", "amended"].includes(r.responseStatus) && !["verified", "completed", "cancelled", "no_change_required"].includes(r.implementationStatus) && (
          <Panel title="Ask the client a question">
            <ActionForm action={clarifyAction} className="flex flex-col gap-3" resetOnSuccess>
              <input type="hidden" name="id" value={r.id} />
              <Textarea
                aria-label="Question for the client"
                name="message"
                isRequired
                minLength={5}
                rows={3}
                placeholder="e.g. Should the Gold Coast office follow the same hours?"
                description="Emails the client with a link to update their request. The request waits for their answer."
              />
              <div>
                <SubmitButton variant="secondary" pendingLabel="Sending…">
                  Send question
                </SubmitButton>
              </div>
            </ActionForm>
          </Panel>
        )}

        {operate && isClosed && (
          <Panel title="Reopen">
            <ActionForm action={reopenAction} className="flex flex-col gap-3">
              <input type="hidden" name="id" value={r.id} />
              <Input aria-label="Reason for reopening" name="reason" isRequired minLength={3} placeholder="Reason (recorded in history)" />
              <SubmitButton variant="secondary" className="w-full" pendingLabel="Reopening…">
                Reopen request
              </SubmitButton>
            </ActionForm>
          </Panel>
        )}

        {operate && draft && !isClosed && (
          <ActionForm action={cancelAction} confirm="Cancel this request? It stays in history and can be reopened." className="flex items-center gap-2">
            <input type="hidden" name="id" value={r.id} />
            <Input aria-label="Reason for cancelling" name="reason" placeholder="Reason for cancelling" className="flex-1" />
            <SubmitButton variant="danger-soft" pendingLabel="…">
              Cancel request
            </SubmitButton>
          </ActionForm>
        )}
      </div>
    </div>
  );

  /* ── Setup: the brief and everything a technician ticks off ── */
  const setupTab = !draft ? (
    <Panel flush>
      <EmptyState title="Nothing to configure yet" description="The setup brief and checklist appear once the client submits." />
    </Panel>
  ) : (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-6">
        <Panel title="Maxo setup brief" description="Everything a technician needs, as plain text." actions={<CopyButton text={brief} label="Copy brief" />}>
          <pre className="whitespace-pre-wrap rounded-md bg-subtle p-4 font-mono text-sm leading-relaxed text-fg">{brief}</pre>
          {draft.greetingMode === "audio" && draft.greetingAudio && (
            <div className="mt-4">
              <ButtonLink variant="secondary" download href={`/api/export/greeting-audio/${draft.greetingAudio.id}?download=1`}>
                Download audio greeting
              </ButtonLink>
            </div>
          )}
          {current?.greetingText && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <CopyButton text={current.greetingText} label="Copy greeting only" />
              {forward?.ok && <CopyButton text={forward.e164} label={`Copy ${forward.e164}`} />}
            </div>
          )}
        </Panel>

        {draft.operation !== "normal" && (
          <Panel title="Return to normal">
            {data.followUps.length === 0 ? (
              <>
                <p className="text-base text-fg-secondary">If Maxo won&apos;t switch back automatically, add a task and we&apos;ll remind the team when the closure ends.</p>
                {operate && (
                  <form action={restoreTaskAction} className="mt-3">
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton variant="secondary" size="sm" pendingLabel="Adding…">
                      Add restore task
                    </SubmitButton>
                  </form>
                )}
              </>
            ) : (
              <ul className="flex flex-col gap-4">
                {data.followUps.map((f) => (
                  <li key={f.id} className="text-base">
                    <p className={cx("text-fg", f.status !== "open" && "text-fg-muted line-through")}>{f.title}</p>
                    <p className="text-fg-muted">{f.status === "open" ? `Due ${formatInstant(f.dueAt, tz)}` : `${f.status === "done" ? "Done" : "Cancelled"} ${f.completedAt ? formatInstant(f.completedAt, tz) : ""}`}</p>
                    {operate && f.status === "open" && (
                      <form action={followUpAction} className="mt-2 flex gap-1">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="taskId" value={f.id} />
                        <Button type="submit" name="status" value="done" size="2xs">
                          Mark done
                        </Button>
                        <Button type="submit" name="status" value="cancelled" variant="ghost" size="2xs">
                          Not needed
                        </Button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>

      <div className="flex flex-col gap-6">
        {checklist.length > 0 && (
          <Panel
            title="Configuration checklist"
            description={`Revision ${current?.revisionNumber} · ${pending === 0 ? "all done" : `${pending} to do`}`}
            flush
          >
            <ul className="divide-y divide-line-subtle">
              {checklist.map((c) => (
                <li key={c.id} className="flex items-start gap-3 px-5 py-3">
                  <span
                    aria-hidden
                    className={cx(
                      "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
                      c.state === "done" ? "border-success bg-success text-fg-inverse" : c.state === "not_applicable" ? "border-line-strong bg-muted text-fg-muted" : "border-line-strong bg-surface",
                    )}
                  >
                    {c.state === "done" && <Check className="size-3" strokeWidth={2.5} />}
                    {c.state === "not_applicable" && <Minus className="size-3" strokeWidth={2} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={cx("text-base", c.state === "not_applicable" ? "text-fg-muted line-through decoration-line-strong" : "text-fg")}>{c.label}</p>
                    {c.completedAt && (
                      <p className="text-sm text-fg-muted">
                        {c.state === "done" ? "Done" : "Not applicable"} · {c.completedByName ?? "System"} · {formatInstant(c.completedAt, tz)}
                      </p>
                    )}
                    {operate && !isClosed && (
                      <form action={checklistAction} className="mt-2 flex gap-1">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="itemId" value={c.id} />
                        {c.state !== "done" && (
                          <Button type="submit" name="state" value="done" size="2xs">
                            Done
                          </Button>
                        )}
                        {c.state !== "not_applicable" && (
                          <Button type="submit" name="state" value="not_applicable" variant="ghost" size="2xs">
                            N/A
                          </Button>
                        )}
                        {c.state !== "pending" && (
                          <Button type="submit" name="state" value="pending" variant="ghost" size="2xs">
                            Undo
                          </Button>
                        )}
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel title="Maxo details">
          <ActionForm action={detailsAction} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={r.id} />
            <Input label="Maxo change reference" name="maxoReference" defaultValue={r.maxoReference ?? ""} isDisabled={!operate} />
            <Textarea label="Verification notes" name="verificationNotes" rows={3} defaultValue={r.verificationNotes} isDisabled={!operate} placeholder="e.g. Test call placed 3:10 pm, greeting played, voicemail received." />
            <Textarea label="Outstanding actions" name="outstandingActions" rows={3} defaultValue={r.outstandingActions} isDisabled={!operate} />
            {operate && (
              <div>
                <SubmitButton variant="secondary" pendingLabel="Saving…">
                  Save details
                </SubmitButton>
              </div>
            )}
          </ActionForm>
        </Panel>
      </div>
    </div>
  );

  /* ── Client: who they are and what's on file ── */
  const clientTab = (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <Panel title="Client contacts">
          <ul className="flex flex-col gap-3 text-base">
            {data.contacts.map((c, i) => (
              <li key={i}>
                <p className="font-medium text-fg">
                  {c.fullName}
                  {c.isPrimary && <span className="font-normal text-fg-muted"> · primary</span>}
                </p>
                <p className="text-fg-secondary">{[c.roleTitle, c.phone, c.email].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
            {data.contacts.length === 0 && <li className="text-fg-muted">No contacts on file.</li>}
          </ul>
          <p className="mt-4 flex items-start gap-1.5 text-sm text-fg-muted">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> Use these numbers to verify forwarding or unusual changes.
          </p>
        </Panel>

        {data.previous.length > 0 && (
          <Panel title="Previous arrangements" flush>
            <ul className="divide-y divide-line-subtle">
              {data.previous.map((p) => (
                <li key={p.id} className="px-5 py-3 text-base">
                  <LinkButton href={`/app/requests/${p.id}`} tone="black">
                    {p.campaignName}
                  </LinkButton>
                  <span className="text-fg-muted"> · {IMPLEMENTATION_STATUS[p.implementationStatus]?.label}</span>
                  {p.greetingText && <p className="mt-1 line-clamp-2 text-fg-secondary">“{p.greetingText}”</p>}
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>

      <Panel title="Phone systems on file" flush>
        {data.phoneSystems.length === 0 ? (
          <EmptyState title="No phone systems recorded" description={<LinkButton href={`/app/clients/${r.clientId}`}>Add them on the client record</LinkButton>} className="py-8" />
        ) : (
          <ul className="divide-y divide-line-subtle">
            {data.phoneSystems.map((p) => (
              <li key={p.id} className="px-5 py-3 text-base">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-fg">{p.name}</span>
                  <span className="font-mono text-sm text-fg-muted">{p.maxoReference ?? "No Maxo ref"}</span>
                </div>
                {p.phoneNumbers.length > 0 && <p className="text-fg-secondary">{p.phoneNumbers.join(", ")}</p>}
                {p.currentArrangement && <p className="mt-0.5 text-fg-muted">Normally: {p.currentArrangement}</p>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );

  /* ── Activity: notes, history, emails ── */
  const activityTab = (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title="History" flush>
        <ol className="divide-y divide-line-subtle">
          {history.map((e) => (
            <li key={e.key} className="flex gap-3 px-5 py-3 text-base">
              <span className="tabular w-40 shrink-0 text-fg-muted">{formatInstant(e.at, tz)}</span>
              <span className="min-w-0">
                <span className="text-fg">{e.label}</span>
                <span className="text-fg-muted"> · {e.actor}</span>
                {e.reason && <span className="block text-fg-secondary">{e.reason}</span>}
              </span>
            </li>
          ))}
          {history.length === 0 && <li className="px-5 py-4 text-base text-fg-muted">No activity yet.</li>}
        </ol>
      </Panel>

      <div className="flex flex-col gap-6">
        <Panel title="Internal notes">
          {operate && (
            <ActionForm action={noteAction} className="flex flex-col gap-3" resetOnSuccess>
              <input type="hidden" name="id" value={r.id} />
              <Textarea aria-label="Note" name="body" isRequired rows={2} placeholder="Only TranTech staff can see notes." />
              <div>
                <SubmitButton variant="secondary" size="sm" pendingLabel="Adding…">
                  Add note
                </SubmitButton>
              </div>
            </ActionForm>
          )}
          <ul className={cx("flex flex-col gap-4", operate && "mt-5")}>
            {data.notes.map((n) => (
              <li key={n.id} className="text-base">
                <p className="whitespace-pre-line text-fg">{n.body}</p>
                <p className="text-sm text-fg-muted">
                  {n.authorName} · {formatInstant(n.createdAt, tz)}
                </p>
              </li>
            ))}
            {data.notes.length === 0 && <li className="text-base text-fg-muted">No notes yet.</li>}
          </ul>
        </Panel>

        {data.emails.length > 0 && (
          <Panel title="Emails" flush>
            <ul className="divide-y divide-line-subtle">
              {data.emails.map((e, i) => (
                <li key={i} className="px-5 py-3 text-base">
                  <p className="text-fg">{e.kind.replace(/_/g, " ")}</p>
                  <p className="text-sm text-fg-muted">
                    {EMAIL_STATUS[e.status]?.label} · {formatInstant(e.sentAt ?? e.createdAt, tz)}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );

  const tabs: SmartTab[] = [
    { id: "request", label: "Request", content: requestTab },
    { id: "setup", label: "Setup", badge: checklist.length > 0 ? `${checklist.length - pending}/${checklist.length}` : null, attention: pending > 0 && ["configuration_in_progress", "configured"].includes(r.implementationStatus), content: setupTab },
    { id: "client", label: "Client", content: clientTab },
    { id: "activity", label: "Activity", badge: data.notes.length || null, content: activityTab },
  ];
  const requested = typeof tabParam === "string" ? tabParam : undefined;
  const defaultTab = tabs.some((t) => t.id === requested) ? requested! : draft && configuringStates.includes(r.implementationStatus) ? "setup" : "request";

  return (
    <>
      <header className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <LinkButton href="/app/requests" tone="gray" size="sm" leadingIcon={<ChevronLeft aria-hidden />} className="mb-1.5">
            Requests
          </LinkButton>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="text-2xl font-semibold text-fg">{r.businessName}</h1>
            <div className="flex items-center gap-1.5">
              <StatusBadge tone={impl?.tone ?? "neutral"}>{impl?.label}</StatusBadge>
              <StatusBadge tone={resp?.tone ?? "neutral"}>{resp?.label}</StatusBadge>
            </div>
          </div>
          <p className="mt-1 text-base text-fg-secondary">
            {r.campaignName} · <span className="font-mono text-sm">{r.reference}</span>
            {current && ` · revision ${current.revisionNumber}`}
          </p>
          <dl className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {meta.map((m) => (
              <div key={m.label} className="flex gap-1.5">
                <dt className="text-fg-muted">{m.label}</dt>
                <dd className="text-fg-secondary">{m.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {operate &&
            draft &&
            transitions.map((t) => (
              <ActionForm key={t.to} action={transitionAction} confirm={t.to === "completed" ? "Complete this request and email the client a confirmation?" : undefined}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="to" value={t.to} />
                <SubmitButton variant={t.tone === "primary" ? "primary" : "secondary"} size="sm" pendingLabel="Updating…">
                  {t.label}
                </SubmitButton>
              </ActionForm>
            ))}
          <ButtonLink href={`/app/clients/${r.clientId}`} size="sm">
            Client record
          </ButtonLink>
        </div>
      </header>

      <div className="mb-5 flex flex-col gap-3 empty:hidden">
        {r.needsReverification && (
          <Alert tone="warning" title="The client changed this request after it was set up">
            Revision {current?.revisionNumber} replaces what was configured. Check the new details, update Maxo, and verify again before completing.
          </Alert>
        )}
        {forward?.ok && !isClosed && (
          <Alert tone={forward.risk === "review" ? "error" : "warning"} title="Call forwarding requested">
            Before enabling forwarding to {forward.display} ({forward.kind}
            {forward.reason ? ` — ${forward.reason}` : ""}), confirm it with the client by calling a contact number already on file — not a number from this request.
          </Alert>
        )}
      </div>

      <SmartTabs tabs={tabs} defaultTab={defaultTab} />
    </>
  );
}
