"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Radio, RadioGroup } from "@/components/ui/radio";
import { SubmitButton } from "@/components/ui/submit-button";
import { TableContainer } from "@/components/ui/table";
import type { EmailProposal } from "@/lib/staff/directory";
import { fillEmailsAction, type FillEmailsState } from "../actions";

const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]";
const td = "border-b border-line-subtle px-3 py-item align-top text-fg";

export function FillEmailsForm({ proposals }: { proposals: EmailProposal[] }) {
  const [state, action] = useActionState(fillEmailsAction, undefined as FillEmailsState);
  const preselected = proposals.filter((p) => p.suggested).length;

  if (proposals.length === 0) {
    return state?.done ? (
      <Alert tone="success" title={`Added ${state.done.updated} email${state.done.updated === 1 ? "" : "s"}`}>
        No other client with a missing email has a match in Autotask. Nothing was sent to anyone.
      </Alert>
    ) : (
      <p className="text-base text-fg-secondary">No client with a missing primary email has an Autotask match to review.</p>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-group">
      <p className="text-base text-fg-secondary">
        {proposals.length} clients matched an Autotask company. For {preselected} of them the best match and contact are already selected: the same person if Autotask has them, otherwise the primary contact. Every contact Autotask has is listed, so pick a different one where it&apos;s wrong, or choose &ldquo;Skip&rdquo;. The email is saved on the client&apos;s current primary contact.
      </p>
      <TableContainer>
        <table aria-label="Emails to fill" className="w-full min-w-190 border-separate border-spacing-0 text-base">
          <thead className="bg-subtle">
            <tr>
              <th scope="col" className={th}>Client</th>
              <th scope="col" className={th}>Autotask company and contacts</th>
            </tr>
          </thead>
          <tbody>
            {proposals.map((p) => (
              <tr key={p.clientId} className="[&:last-child>td]:border-0">
                <td className={`${td} w-64`}>
                  <div className="font-medium">{p.businessName}</div>
                  <div className="text-sm text-fg-muted">{p.contactName}</div>
                </td>
                <td className={td}>
                  <RadioGroup name={`pick:${p.clientId}`} aria-label={`Email for ${p.businessName}`} defaultValue={p.suggested ? `${p.suggested.directoryId}:${p.suggested.contactId}` : "skip"} className="gap-3">
                    {p.candidates.map((c) => (
                      <div key={c.directoryId} className="flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-secondary">
                          <span className="font-medium text-fg">{c.companyName}</span>
                          {c.location && <span>{c.location}</span>}
                          {c.match === "similar" && <Badge tone="warning" size="sm">Similar name</Badge>}
                          {!c.active && <Badge tone="neutral" size="sm">Inactive</Badge>}
                        </div>
                        {c.contacts.length === 0 && <p className="pl-8 text-sm text-fg-muted">No contacts in Autotask</p>}
                        {c.contacts.map((k) => (
                          <Radio key={k.id} value={`${c.directoryId}:${k.id}`} isDisabled={!k.email} aria-label={`${k.name}, ${k.email ?? "no email"}, at ${c.companyName}`}>
                            <span className="flex flex-wrap items-baseline gap-x-2">
                              <span>{k.name}</span>
                              {k.primary && <Badge tone="accent" size="sm">Primary</Badge>}
                              {!k.active && <Badge tone="neutral" size="sm">Inactive</Badge>}
                              {k.email ? <span className="break-all text-fg-secondary">{k.email}</span> : <span className="text-fg-muted">no valid email</span>}
                              {(k.title || k.phone) && <span className="text-sm text-fg-muted">{[k.title, k.phone].filter(Boolean).join(" · ")}</span>}
                            </span>
                          </Radio>
                        ))}
                      </div>
                    ))}
                    <Radio value="skip">
                      <span className="text-fg-secondary">Skip this client</span>
                    </Radio>
                  </RadioGroup>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableContainer>
      {state?.error && <Alert tone="error" title={state.error} />}
      {state?.done && (
        <Alert tone="success" title={`Added ${state.done.updated} email${state.done.updated === 1 ? "" : "s"}`}>
          {state.done.skipped > 0 ? `${state.done.skipped} skipped because they already had an email or Autotask had none. ` : ""}Nothing was sent to anyone.
        </Alert>
      )}
      <div>
        <SubmitButton pendingLabel="Saving emails…">Save selected emails</SubmitButton>
      </div>
    </form>
  );
}
