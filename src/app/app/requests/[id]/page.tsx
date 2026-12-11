import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/staff/action-form";
import { ActivityTimeline, type TimelineEvent } from "@/components/staff/workspace/activity-timeline";
import { ClosureCalendar } from "@/components/staff/workspace/closure-calendar";
import { ChangedNotice } from "@/components/staff/workspace/changed-notice";
import { RevisionChanges } from "@/components/staff/workspace/revision-changes";
import { diffRevisions } from "@/lib/staff/revision-diff";
import { ClosureSummary } from "@/components/staff/closure-summary";
import { ConfigurationChecklist } from "@/components/staff/workspace/configuration-checklist";
import { RequestDetailHeader } from "@/components/staff/workspace/request-detail-header";
import { RequestDetailShell } from "@/components/staff/workspace/request-detail-shell";
import { RequestOverflowMenu } from "@/components/staff/workspace/request-overflow-menu";
import { CallHandlingSummary, ContactSummary } from "@/components/staff/workspace/request-summaries";
import { TechnicianAssignment } from "@/components/staff/workspace/technician-assignment";
import type { TabDef } from "@/components/staff/workspace/animated-tabs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { can, requireStaff } from "@/lib/auth/staff";
import { EMAIL_STATUS, IMPLEMENTATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { checkForwardingNumber } from "@/lib/phone";
import { configurationBrief, getRequest } from "@/lib/staff/requests";
import { summariseClosure } from "@/lib/staff/closure";
import { TICKET_TYPE_LABEL } from "@/lib/tickets/schedule";
import { requestTypeLabel } from "@/lib/staff/views";
import { deriveStatus } from "@/lib/staff/workflow";
import { formatInstant, timezoneAbbreviation } from "@/lib/time";
import { cx } from "@/utils/cx";
import { detailsAction, followUpAction, noteAction, restoreTaskAction } from "../actions";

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
  const status = deriveStatus(r.implementationStatus, r.responseStatus);
  const brief = configurationBrief(data);
  const forward = draft?.callOption === "forward" ? checkForwardingNumber(draft.forwardNumber) : null;
  const pending = checklist.filter((c) => c.state === "pending").length;
  const isClosed = closedStates.includes(r.implementationStatus);
  const assignee = data.staffList.find((s) => s.id === r.assignedTo)?.fullName ?? null;
  const closure = summariseClosure(draft, tz, r.closureStartsAt);

  const digits = (v: string | null | undefined) => (v ?? "").replace(/D/g, "");
  const contactOnFile = draft
    ? data.contacts.some((c) => (c.email && draft.contactEmail && c.email.toLowerCase() === draft.contactEmail.toLowerCase()) || (digits(c.phone).length >= 6 && digits(c.phone) === digits(draft.contactPhone)))
    : undefined;
  const diff = draft && data.previousDraft ? diffRevisions({ draft: data.previousDraft.draft, greetingText: data.previousDraft.greetingText }, { draft, greetingText: current?.greetingText ?? null }) : null;

  const scopeLabel = !draft
    ? ""
    : draft.scope.mode === "selected"
      ? [...data.locations.filter((l) => draft.scope.locationIds.includes(l.id)).map((l) => l.name), ...data.phoneSystems.filter((p) => draft.scope.phoneSystemIds.includes(p.id)).map((p) => p.name)].join(", ") || "Selected locations"
      : data.phoneSystems.length
        ? `All phone systems (${data.phoneSystems.map((p) => p.name).join(", ")})`
        : "All phone systems";

  const events: TimelineEvent[] = [
    ...data.history.map((h) => ({
      key: `h${h.id}`,
      at: h.createdAt,
      label: (h.track === "response" ? RESPONSE_STATUS[h.toStatus]?.label : IMPLEMENTATION_STATUS[h.toStatus]?.label) ?? h.toStatus,
      actor: h.actorType === "staff" ? (h.actorName ?? "Staff") : h.actorType === "client" ? "Client" : "System",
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

  const metaBits = [
    draft ? requestTypeLabel(draft.operation) : "Not submitted yet",
    current ? `${current.revisionNumber > 1 ? "Amended" : "Submitted"} ${formatInstant(current.submittedAt, tz)} ${timezoneAbbreviation(tz, current.submittedAt)}` : null,
    r.reference,
    current && current.revisionNumber > 1 ? `Revision ${current.revisionNumber}` : null,
  ].filter(Boolean);

  /* ── Request: what was asked ── */
  const requestTab = !draft ? (
    <Panel flush>
      <EmptyState
        title={r.responseStatus === "in_progress" ? "The client is filling this in" : "No response yet"}
        description={r.draftUpdatedAt ? `Draft last saved ${formatInstant(r.draftUpdatedAt, tz)}. Drafts aren't shown to staff until submitted.` : "The client hasn't started their request."}
      />
    </Panel>
  ) : (
    <div className="flex flex-col gap-4">
      <ContactSummary name={draft.contactName} email={draft.contactEmail} phone={draft.contactPhone} onFile={contactOnFile} />
      <ClosureSummary view={closure} />
      {draft.periods.length > 0 && (
        <Panel title="Calendar confirmation" description={`Days affected, in ${closure.timezone.name} time.`}>
          <ClosureCalendar periods={draft.periods} timezone={tz} />
        </Panel>
      )}
      <CallHandlingSummary draft={draft} greetingText={current?.greetingText ?? null} scopeLabel={scopeLabel} timezone={tz} audioSrc={draft.greetingAudio ? `/api/export/greeting-audio/${draft.greetingAudio.id}` : undefined} />
      {diff && current && data.previousDraft && <RevisionChanges diff={diff} revisionNumber={current.revisionNumber} previousNumber={data.previousDraft.revisionNumber} />}
      <Panel title="Internal notes" description="Staff only. Never shown to the customer.">
        {data.notes.length === 0 && !r.verificationNotes && !r.outstandingActions ? (
          <p className="text-base text-fg-muted">No internal notes yet. Add them on the Activity tab.</p>
        ) : (
          <ul className="flex flex-col gap-3 text-base">
            {r.verificationNotes && <li><p className="text-sm text-fg-muted">Verification notes</p><p className="whitespace-pre-line text-fg">{r.verificationNotes}</p></li>}
            {r.outstandingActions && <li><p className="text-sm text-fg-muted">Outstanding actions</p><p className="whitespace-pre-line text-fg">{r.outstandingActions}</p></li>}
            {data.notes.slice(0, 3).map((n) => (
              <li key={n.id}><p className="whitespace-pre-line text-fg">{n.body}</p><p className="text-sm text-fg-muted">{n.authorName} · {formatInstant(n.createdAt, tz)}</p></li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );

  /* ── Setup: the brief, the checklist and Maxo details ── */
  const setupTab = !draft ? (
    <Panel flush>
      <EmptyState title="Nothing to configure yet" description="The setup brief and checklist appear once the client submits." />
    </Panel>
  ) : (
    <div className="flex flex-col gap-4">
      {checklist.length > 0 && <ConfigurationChecklist requestId={r.id} items={checklist} revision={current?.revisionNumber} timezone={tz} editable={operate && !isClosed} />}

      <Panel title="Maxo setup brief" description="Everything a technician needs, as plain text." actions={<CopyButton text={brief} label="Copy brief" />}>
        <pre className="whitespace-pre-wrap rounded-md bg-subtle p-4 font-mono text-sm leading-relaxed text-fg">{brief}</pre>
        {draft.greetingMode === "audio" && draft.greetingAudio && (
          <div className="mt-4">
            <ButtonLink variant="secondary" download href={`/api/export/greeting-audio/${draft.greetingAudio.id}?download=1`}>
              Download audio greeting
            </ButtonLink>
          </div>
        )}
        {draft.periods.length <= 1 && (current?.greetingText || forward?.ok) && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {current?.greetingText && <CopyButton text={current.greetingText} label="Copy greeting only" />}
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

      {draft.operation !== "normal" && (
        <Panel
          title="Support tickets"
          description={
            data.ticketing.enabled
              ? `A ticket goes to ${data.ticketing.email} ${data.ticketing.activationLeadHours} hours before each change and ${data.ticketing.restoreLeadHours} hours before phones return to normal.`
              : undefined
          }
        >
          {!data.ticketing.enabled ? (
            <p className="text-base text-fg-secondary">
              Support tickets are off, so nobody will be reminded when these changes are due.{" "}
              {can(staff, "admin") ? <LinkButton href="/app/settings#support-tickets">Turn them on in Settings</LinkButton> : "An administrator can turn them on in Settings."}
            </p>
          ) : data.ticketing.timeline.length === 0 ? (
            <p className="text-base text-fg-secondary">There are no dated changes in this request.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {data.ticketing.timeline.map((e) => {
                const t = e.ticket;
                const state = t
                  ? { tone: EMAIL_STATUS[t.status]?.tone ?? "neutral", label: EMAIL_STATUS[t.status]?.label ?? t.status, note: `Ticket ${t.sentAt ? "sent" : "queued"} ${formatInstant(t.sentAt ?? t.createdAt, tz)}` }
                  : e.phase === "missed"
                    ? { tone: "neutral" as const, label: "No ticket", note: "The change was due before a ticket could be raised." }
                    : e.phase === "due"
                      ? { tone: "info" as const, label: "Due now", note: "Raised on the next scheduled run (every 15 minutes)." }
                      : { tone: "neutral" as const, label: "Scheduled", note: `Ticket will be raised ${formatInstant(e.sendAt, tz)}` };
                return (
                  <li key={e.key} className="flex items-start justify-between gap-3 text-base">
                    <div>
                      <p className="text-fg">
                        {TICKET_TYPE_LABEL[e.type]} by {formatInstant(e.dueAt, tz)} {timezoneAbbreviation(tz, e.dueAt)}
                      </p>
                      <p className="text-fg-muted">{state.note}</p>
                    </div>
                    <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
                  </li>
                );
              })}
            </ul>
          )}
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
  );

  /* ── Client: who they are and what's on file ── */
  const clientTab = (
    <div className="flex flex-col gap-4">
      <Panel title="Contacts on file" description="Use these numbers to verify forwarding or unusual changes.">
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
      </Panel>

      <Panel title="Phone systems" flush>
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
  );

  /* ── Activity: notes, history, emails ── */
  const activityTab = (
    <div className="flex flex-col gap-4">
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

      <Panel title="History">
        <ActivityTimeline events={events} timezone={tz} />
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
  );

  const tabs: TabDef[] = [
    { id: "request", label: "Request", content: requestTab },
    { id: "setup", label: "Setup", badge: checklist.length > 0 ? `${checklist.length - pending}/${checklist.length}` : null, attention: pending > 0 && ["configuration_in_progress", "configured"].includes(r.implementationStatus), content: setupTab },
    { id: "client", label: "Client", content: clientTab },
    { id: "activity", label: "Activity", badge: data.notes.length || null, content: activityTab },
  ];
  const requested = typeof tabParam === "string" ? tabParam : undefined;
  const defaultTab = tabs.some((t) => t.id === requested) ? requested! : draft && configuringStates.includes(r.implementationStatus) ? "setup" : "request";

  const banners = (
    <>
      <ChangedNotice
        key={r.id}
        requestId={r.id}
        unseen={r.revisionCount > r.staffSeenRevision}
        amended={r.revisionCount > 1}
        revisionNumber={r.revisionCount}
        change={{ id: r.id, implementationStatus: r.implementationStatus, responseStatus: r.responseStatus, assignedName: assignee }}
      />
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
    </>
  );

  return (
    <RequestDetailShell
      header={
        <RequestDetailHeader
          businessName={r.businessName}
          campaignId={r.campaignId}
          campaignName={r.campaignName}
          meta={metaBits.join(" · ")}
          status={status}
          assignment={
            <TechnicianAssignment requestId={r.id} assignedTo={r.assignedTo} technicians={data.staffList} meId={staff.id} editable={operate && Boolean(draft) && !isClosed} />
          }
          menu={<RequestOverflowMenu requestId={r.id} clientId={r.clientId} brief={brief} canOperate={operate} isClosed={isClosed} canCancel={Boolean(draft)} />}
        />
      }
      banners={banners}
      tabs={tabs}
      defaultTab={defaultTab}
      change={{ id: r.id, implementationStatus: r.implementationStatus, responseStatus: r.responseStatus, assignedName: assignee }}
      bar={{
        requestId: r.id,
        implementationStatus: r.implementationStatus,
        responseStatus: r.responseStatus,
        step: status.step,
        hasDraft: Boolean(draft),
        operation: draft?.operation ?? null,
        checklistPending: pending,
        checklistTotal: checklist.length,
        canOperate: operate,
        clarificationMessage: r.clarificationMessage,
      }}
    />
  );
}
