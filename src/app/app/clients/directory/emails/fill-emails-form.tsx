"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { SubmitButton } from "@/components/ui/submit-button";
import { TableContainer } from "@/components/ui/table";
import type { EmailProposal } from "@/lib/staff/directory";
import { fillEmailsAction, type FillEmailsState } from "../actions";

const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]";
const td = "border-b border-line-subtle px-3 py-item align-top text-fg";

export function FillEmailsForm({ proposals }: { proposals: EmailProposal[] }) {
  const [state, action] = useActionState(fillEmailsAction, undefined as FillEmailsState);
  const ready = proposals.filter((p) => p.recommended).length;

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
        {ready} of {proposals.length} have one active company with the same name and a primary contact email, and are ticked. Others need a look: tick the right company yourself, or leave them.
      </p>
      <TableContainer>
        <table aria-label="Emails to fill" className="w-full min-w-190 border-separate border-spacing-0 text-base">
          <thead className="bg-subtle">
            <tr>
              <th scope="col" className={th}>Client</th>
              <th scope="col" className={th}>Autotask company</th>
              <th scope="col" className={th}>Autotask primary contact</th>
            </tr>
          </thead>
          <tbody>
            {proposals.map((p) => (
              <tr key={p.clientId} className="[&:last-child>td]:border-0">
                <td className={td}>
                  <div className="font-medium">{p.businessName}</div>
                  <div className="text-sm text-fg-muted">{p.contactName}</div>
                </td>
                <td className={td} colSpan={2}>
                  <div className="flex flex-col gap-2">
                    {p.candidates.map((c) => {
                      const usable = Boolean(c.primary?.email);
                      return (
                        <div key={c.directoryId} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-4">
                          <Checkbox name="pair" value={`${p.clientId}:${c.directoryId}`} defaultSelected={p.recommended === c.directoryId} isDisabled={!usable} aria-label={`Use ${c.companyName} for ${p.businessName}`}>
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span>{c.companyName}</span>
                              {c.match === "similar" && <Badge tone="warning" size="sm">Similar name</Badge>}
                              {!c.active && <Badge tone="neutral" size="sm">Inactive</Badge>}
                            </span>
                          </Checkbox>
                          <div className="text-fg-secondary">
                            {c.primary ? (
                              usable ? (
                                <>
                                  {c.primary.name} <span className="text-fg-muted">·</span> <span className="break-all text-fg">{c.primary.email}</span>
                                </>
                              ) : (
                                <span className="text-fg-muted">{c.primary.name}: no valid email in Autotask</span>
                              )
                            ) : (
                              <span className="text-fg-muted">No primary contact in Autotask</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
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
        <SubmitButton pendingLabel="Saving emails…">Add ticked emails</SubmitButton>
      </div>
    </form>
  );
}
