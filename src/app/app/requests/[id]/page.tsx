import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Minus, TriangleAlert } from "lucide-react";
import { RequestSummary } from "@/components/portal/summary";
import { ActionForm } from "@/components/staff/action-form";
import { buttonClass, cx, DescriptionList, Empty, Notice, PageHeader, Panel, Status } from "@/components/ui";
import { CopyButton, SubmitButton } from "@/components/ui/client";
import { can, requireStaff } from "@/lib/auth/staff";
import { EMAIL_STATUS, IMPLEMENTATION_STATUS, INVITATION_STATUS, RESPONSE_STATUS } from "@/lib/labels";
import { checkForwardingNumber } from "@/lib/phone";
import { availableTransitions, configurationBrief, getRequest } from "@/lib/staff/requests";
import { formatInstant, timezoneLabel } from "@/lib/time";
import { assignAction, cancelAction, checklistAction, clarifyAction, detailsAction, followUpAction, noteAction, reopenAction, restoreTaskAction, transitionAction } from "../actions";

export const metadata: Metadata = { title: "Request" };

export default async function RequestPage({ params }: PageProps<"/app/requests/[id]">) {
  const { id } = await params;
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
  const closedStates = ["completed", "cancelled", "no_change_required"];

  return (
    <>
      <PageHeader
        back={{ href: "/app/requests", label: "Requests" }}
        title={r.businessName}
        description={
          <>
            {r.campaignName} · <span className="font-mono text-[13px]">{r.reference}</span>
            {current && ` · revision ${current.revisionNumber}`}
          </>
        }
        actions={
          <Link href={`/app/clients/${r.clientId}`} className={buttonClass("secondary", "sm")}>
            Client record
          </Link>
        }
      />

      {r.needsReverification && (
        <Notice tone="warning" title="The client changed this request after it was set up" className="mb-4">
          Revision {current?.revisionNumber} replaces what was configured. Check the new details, update Maxo, and verify again before completing.
        </Notice>
      )}
      {forward?.ok && !closedStates.includes(r.implementationStatus) && (
        <Notice tone={forward.risk === "review" ? "danger" : "warning"} title="Call forwarding requested" className="mb-4">
          Before enabling forwarding to {forward.display} ({forward.kind}{forward.reason ? ` — ${forward.reason}` : ""}), confirm it with the client by calling a contact number already on file — not a number from this request.
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          {!draft ? (
            <Panel>
              <Empty title={r.responseStatus === "in_progress" ? "The client is filling this in" : "No response yet"}>
                {r.draftUpdatedAt ? `Draft last saved ${formatInstant(r.draftUpdatedAt, tz)}. Drafts aren't shown to staff until submitted.` : "The client hasn't started their request."}
              </Empty>
            </Panel>
          ) : (
            <>
              <Panel title="What the client asked for" description={`Submitted ${current ? formatInstant(current.submittedAt, tz) : ""} · times are ${timezoneLabel(tz)} time`}>
                <RequestSummary draft={draft} ctx={{ timezone: tz, locations: data.locations, phoneSystems: data.phoneSystems }} />
              </Panel>

              <Panel title="Maxo setup brief" description="Everything a technician needs, as plain text." actions={<CopyButton text={brief} label="Copy brief" />}>
                <pre className="whitespace-pre-wrap rounded-[var(--radius-card)] bg-sunken p-4 font-mono text-[12px] leading-relaxed text-ink">{brief}</pre>
                {current?.greetingText && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <CopyButton text={current.greetingText} label="Copy greeting only" />
                    {forward?.ok && <CopyButton text={forward.e164} label={`Copy ${forward.e164}`} />}
                  </div>
                )}
              </Panel>
            </>
          )}

          <Panel title="Phone systems on file" flush>
            {data.phoneSystems.length === 0 ? (
              <Empty title="No phone systems recorded">
                <Link className="link" href={`/app/clients/${r.clientId}`}>
                  Add them on the client record
                </Link>
              </Empty>
            ) : (
              <ul className="divide-y divide-line">
                {data.phoneSystems.map((p) => (
                  <li key={p.id} className="px-5 py-3 text-[13px]">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium text-ink">{p.name}</span>
                      <span className="font-mono text-[12px] text-muted">{p.maxoReference ?? "No Maxo ref"}</span>
                    </div>
                    {p.phoneNumbers.length > 0 && <p className="text-ink-2">{p.phoneNumbers.join(", ")}</p>}
                    {p.currentArrangement && <p className="mt-0.5 text-muted">Normally: {p.currentArrangement}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="History" flush>
            <ol className="divide-y divide-line">
              {[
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
              ]
                .sort((a, b) => b.at.getTime() - a.at.getTime())
                .map((e) => (
                  <li key={e.key} className="flex gap-3 px-5 py-3 text-[13px]">
                    <span className="tabular w-36 shrink-0 text-muted">{formatInstant(e.at, tz)}</span>
                    <span className="min-w-0">
                      <span className="text-ink">{e.label}</span>
                      <span className="text-muted"> · {e.actor}</span>
                      {e.reason && <span className="block text-ink-2">{e.reason}</span>}
                    </span>
                  </li>
                ))}
              {data.history.length === 0 && data.revisions.length === 0 && <li className="px-5 py-4 text-[13px] text-muted">No activity yet.</li>}
            </ol>
          </Panel>

          {data.previous.length > 0 && (
            <Panel title="Previous arrangements" flush>
              <ul className="divide-y divide-line">
                {data.previous.map((p) => (
                  <li key={p.id} className="px-5 py-3 text-[13px]">
                    <Link className="font-medium text-ink hover:underline" href={`/app/requests/${p.id}`}>
                      {p.campaignName}
                    </Link>
                    <span className="text-muted"> · {IMPLEMENTATION_STATUS[p.implementationStatus]?.label}</span>
                    {p.greetingText && <p className="mt-1 line-clamp-2 text-ink-2">“{p.greetingText}”</p>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <aside className="space-y-6">
          <Panel title="Status">
            <DescriptionList
              className="sm:grid-cols-[110px_1fr]"
              items={[
                { label: "Setup", value: <Status tone={impl?.tone ?? "neutral"}>{impl?.label}</Status> },
                { label: "Client", value: <Status tone={resp?.tone ?? "neutral"}>{resp?.label}</Status> },
                { label: "Closure", value: r.closureStartsAt ? `${formatInstant(r.closureStartsAt, tz)} → ${r.closureEndsAt ? formatInstant(r.closureEndsAt, tz) : "?"}` : "—" },
                { label: "Invitation", value: data.invitation ? `${INVITATION_STATUS[data.invitation.status]?.label}${data.invitation.firstInteractionAt ? " · opened by client" : data.invitation.passiveAccessCount ? " · link scanned/previewed" : ""}` : "None live" },
              ]}
            />
            {operate && transitions.length > 0 && draft && (
              <div className="mt-5 space-y-2 border-t border-line pt-4">
                {transitions.map((t) => (
                  <ActionForm key={t.to} action={transitionAction} confirm={t.to === "completed" ? "Complete this request and email the client a confirmation?" : undefined}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="to" value={t.to} />
                    <SubmitButton variant={t.tone === "primary" ? "primary" : "secondary"} className="w-full" pendingLabel="Updating…">
                      {t.label}
                    </SubmitButton>
                  </ActionForm>
                ))}
                {["configured", "configuration_in_progress"].includes(r.implementationStatus) && pending > 0 && <p className="text-[12px] text-muted">{pending} checklist item{pending === 1 ? "" : "s"} still to do.</p>}
              </div>
            )}
            {operate && closedStates.includes(r.implementationStatus) && (
              <ActionForm action={reopenAction} className="mt-5 space-y-2 border-t border-line pt-4">
                <input type="hidden" name="id" value={r.id} />
                <label htmlFor="reopen-reason" className="text-[13px] font-medium text-ink-2">
                  Reopen
                </label>
                <input id="reopen-reason" name="reason" required minLength={3} placeholder="Reason (recorded in history)" className="control" />
                <SubmitButton variant="secondary" className="w-full" pendingLabel="Reopening…">
                  Reopen request
                </SubmitButton>
              </ActionForm>
            )}
          </Panel>

          {operate && draft && !closedStates.includes(r.implementationStatus) && (
            <Panel title="Assigned technician">
              <ActionForm action={assignAction} className="flex gap-2">
                <input type="hidden" name="id" value={r.id} />
                <label htmlFor="assignee" className="sr-only">
                  Technician
                </label>
                <select id="assignee" name="assignee" defaultValue={r.assignedTo ?? ""} className="control">
                  <option value="">Unassigned</option>
                  {data.staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName}
                      {s.id === staff.id ? " (me)" : ""}
                    </option>
                  ))}
                </select>
                <SubmitButton variant="secondary" pendingLabel="…">
                  Save
                </SubmitButton>
              </ActionForm>
            </Panel>
          )}

          {checklist.length > 0 && (
            <Panel title="Configuration checklist" description={`Revision ${current?.revisionNumber}`} flush>
              <ul className="divide-y divide-line">
                {checklist.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 px-5 py-3">
                    <span aria-hidden className={cx("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border", c.state === "done" ? "border-success bg-success text-white" : c.state === "not_applicable" ? "border-line-strong bg-sunken text-subtle" : "border-line-strong")}>
                      {c.state === "done" && <Check size={12} strokeWidth={2.5} />}
                      {c.state === "not_applicable" && <Minus size={12} strokeWidth={2} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={cx("text-[13px]", c.state === "not_applicable" ? "text-muted line-through decoration-line-strong" : "text-ink")}>{c.label}</p>
                      {c.completedAt && (
                        <p className="text-[12px] text-muted">
                          {c.state === "done" ? "Done" : "Not applicable"} · {c.completedByName ?? "System"} · {formatInstant(c.completedAt, tz)}
                        </p>
                      )}
                      {operate && !closedStates.includes(r.implementationStatus) && (
                        <form action={checklistAction} className="mt-1.5 flex gap-1">
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="itemId" value={c.id} />
                          {c.state !== "done" && (
                            <button name="state" value="done" className={buttonClass("secondary", "sm", "h-7 px-2 text-[12px]")}>
                              Done
                            </button>
                          )}
                          {c.state !== "not_applicable" && (
                            <button name="state" value="not_applicable" className={buttonClass("ghost", "sm", "h-7 px-2 text-[12px]")}>
                              N/A
                            </button>
                          )}
                          {c.state !== "pending" && (
                            <button name="state" value="pending" className={buttonClass("ghost", "sm", "h-7 px-2 text-[12px]")}>
                              Undo
                            </button>
                          )}
                        </form>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {draft && (
            <Panel title="Maxo details">
              <ActionForm action={detailsAction} className="space-y-3">
                <input type="hidden" name="id" value={r.id} />
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="maxoReference" className="text-[13px] font-medium text-ink-2">
                    Maxo change reference
                  </label>
                  <input id="maxoReference" name="maxoReference" defaultValue={r.maxoReference ?? ""} className="control" disabled={!operate} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="verificationNotes" className="text-[13px] font-medium text-ink-2">
                    Verification notes
                  </label>
                  <textarea id="verificationNotes" name="verificationNotes" defaultValue={r.verificationNotes} className="control min-h-[72px]" disabled={!operate} placeholder="e.g. Test call placed 3:10 pm, greeting played, voicemail received." />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="outstandingActions" className="text-[13px] font-medium text-ink-2">
                    Outstanding actions
                  </label>
                  <textarea id="outstandingActions" name="outstandingActions" defaultValue={r.outstandingActions} className="control min-h-[72px]" disabled={!operate} />
                </div>
                {operate && (
                  <SubmitButton variant="secondary" pendingLabel="Saving…">
                    Save details
                  </SubmitButton>
                )}
              </ActionForm>
            </Panel>
          )}

          {draft && draft.operation !== "normal" && (
            <Panel title="Return to normal">
              {data.followUps.length === 0 ? (
                <>
                  <p className="text-[13px] text-muted">If Maxo won&apos;t switch back automatically, add a task and we&apos;ll remind the team when the closure ends.</p>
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
                <ul className="space-y-3">
                  {data.followUps.map((f) => (
                    <li key={f.id} className="text-[13px]">
                      <p className={cx("text-ink", f.status !== "open" && "text-muted line-through")}>{f.title}</p>
                      <p className="text-muted">{f.status === "open" ? `Due ${formatInstant(f.dueAt, tz)}` : `${f.status === "done" ? "Done" : "Cancelled"} ${f.completedAt ? formatInstant(f.completedAt, tz) : ""}`}</p>
                      {operate && f.status === "open" && (
                        <form action={followUpAction} className="mt-1.5 flex gap-1">
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="taskId" value={f.id} />
                          <button name="status" value="done" className={buttonClass("secondary", "sm", "h-7 px-2 text-[12px]")}>
                            Mark done
                          </button>
                          <button name="status" value="cancelled" className={buttonClass("ghost", "sm", "h-7 px-2 text-[12px]")}>
                            Not needed
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {operate && draft && ["submitted", "amended"].includes(r.responseStatus) && !["verified", "completed", "cancelled", "no_change_required"].includes(r.implementationStatus) && (
            <Panel title="Ask the client a question">
              <ActionForm action={clarifyAction} className="space-y-2" resetOnSuccess>
                <input type="hidden" name="id" value={r.id} />
                <label htmlFor="message" className="sr-only">
                  Question for the client
                </label>
                <textarea id="message" name="message" required minLength={5} className="control min-h-[80px]" placeholder="e.g. Should the Gold Coast office follow the same hours?" />
                <p className="text-[12px] text-muted">Emails the client with a link to update their request. The request waits for their answer.</p>
                <SubmitButton variant="secondary" pendingLabel="Sending…">
                  Send question
                </SubmitButton>
              </ActionForm>
            </Panel>
          )}
          {r.clarificationMessage && (
            <Notice tone="info" title="Waiting on the client">
              <p className="whitespace-pre-line">{r.clarificationMessage}</p>
            </Notice>
          )}

          <Panel title="Internal notes">
            {operate && (
              <ActionForm action={noteAction} className="space-y-2" resetOnSuccess>
                <input type="hidden" name="id" value={r.id} />
                <label htmlFor="note" className="sr-only">
                  Note
                </label>
                <textarea id="note" name="body" required className="control min-h-[64px]" placeholder="Only TranTech staff can see notes." />
                <SubmitButton variant="secondary" size="sm" pendingLabel="Adding…">
                  Add note
                </SubmitButton>
              </ActionForm>
            )}
            <ul className="mt-4 space-y-3">
              {data.notes.map((n) => (
                <li key={n.id} className="text-[13px]">
                  <p className="whitespace-pre-line text-ink">{n.body}</p>
                  <p className="text-[12px] text-muted">
                    {n.authorName} · {formatInstant(n.createdAt, tz)}
                  </p>
                </li>
              ))}
              {data.notes.length === 0 && <li className="text-[13px] text-muted">No notes yet.</li>}
            </ul>
          </Panel>

          <Panel title="Client contacts">
            <ul className="space-y-2 text-[13px]">
              {data.contacts.map((c, i) => (
                <li key={i}>
                  <p className="font-medium text-ink">
                    {c.fullName}
                    {c.isPrimary && <span className="font-normal text-muted"> · primary</span>}
                  </p>
                  <p className="text-ink-2">{[c.roleTitle, c.phone, c.email].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
              {data.contacts.length === 0 && <li className="text-muted">No contacts on file.</li>}
            </ul>
            <p className="mt-3 flex items-start gap-1.5 text-[12px] text-muted">
              <TriangleAlert size={12} className="mt-0.5 shrink-0" aria-hidden /> Use these numbers to verify forwarding or unusual changes.
            </p>
          </Panel>

          {data.emails.length > 0 && (
            <Panel title="Emails" flush>
              <ul className="divide-y divide-line">
                {data.emails.map((e, i) => (
                  <li key={i} className="px-5 py-2.5 text-[12px]">
                    <p className="text-ink">{e.kind.replace(/_/g, " ")}</p>
                    <p className="text-muted">
                      {EMAIL_STATUS[e.status]?.label} · {formatInstant(e.sentAt ?? e.createdAt, tz)}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {operate && draft && !closedStates.includes(r.implementationStatus) && (
            <ActionForm action={cancelAction} confirm="Cancel this request? It stays in history and can be reopened." className="flex gap-2">
              <input type="hidden" name="id" value={r.id} />
              <input name="reason" placeholder="Reason for cancelling" className="control h-8 min-h-8 py-1 text-[13px]" />
              <SubmitButton variant="danger" size="sm" pendingLabel="…">
                Cancel request
              </SubmitButton>
            </ActionForm>
          )}
        </aside>
      </div>
    </>
  );
}
