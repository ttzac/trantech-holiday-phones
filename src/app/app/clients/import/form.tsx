"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Checkbox } from "@/components/ui/checkbox";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { cx } from "@/utils/cx";
import { importAction, type ImportState } from "../actions";

const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted";
const td = "border-b border-line-subtle px-3 py-2";

export function ImportForm() {
  const [state, action] = useActionState(importAction, undefined as ImportState);

  if (state?.done) {
    return (
      <Alert
        tone="success"
        className="mt-6"
        title={`Imported ${state.done.imported} client${state.done.imported === 1 ? "" : "s"}`}
        actions={
          <ButtonLink href="/app/clients" variant="secondary" size="sm">
            View clients
          </ButtonLink>
        }
      >
        {state.done.skipped > 0 && <p>{state.done.skipped} row(s) were skipped.</p>}
      </Alert>
    );
  }

  const rows = state?.rows ?? [];
  const errors = rows.filter((r) => r.errors.length).length;
  const dupes = rows.filter((r) => !r.errors.length && r.duplicateOf).length;

  return (
    <div className="mt-6 flex flex-col gap-group">
      {state?.error && <Alert tone="error" title={state.error} />}
      {!rows.length ? (
        <form action={action} className="flex flex-col gap-item">
          <input type="hidden" name="op" value="preview" />
          <input
            type="file"
            name="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            className="block text-base text-fg-secondary file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-surface file:px-3 file:py-2 file:text-base file:font-medium file:text-fg file:shadow-button hover:file:bg-subtle"
          />
          <p className="text-sm text-fg-muted">Or paste CSV text:</p>
          <Textarea name="csv" aria-label="CSV text" rows={6} className="[&_textarea]:font-mono [&_textarea]:text-sm" placeholder={"business_name,state,contact_name,contact_email\nExample Pty Ltd,QLD,Sam Smith,sam@example.com"} />
          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton pendingLabel="Checking…">Preview import</SubmitButton>
          </div>
        </form>
      ) : (
        <form action={action} className="flex flex-col gap-item">
          <input type="hidden" name="op" value="commit" />
          <input type="hidden" name="csv" value={state?.csv ?? ""} />
          <p className="text-base text-fg">
            {rows.length} row{rows.length === 1 ? "" : "s"} · <span className="text-success-text">{rows.length - errors - dupes} ready</span>
            {dupes > 0 && <span className="text-warning-text"> · {dupes} possible duplicate{dupes === 1 ? "" : "s"}</span>}
            {errors > 0 && <span className="text-error-text"> · {errors} with errors (won&apos;t be imported)</span>}
          </p>
          <div className="max-h-105 overflow-auto border-y border-line-subtle">
            <table aria-label="Import preview" className="w-full min-w-190 border-separate border-spacing-0 text-base">
              <thead className="sticky top-0 z-10 bg-subtle">
                <tr>
                  <th scope="col" className={th}>Line</th>
                  <th scope="col" className={th}>Business</th>
                  <th scope="col" className={th}>State</th>
                  <th scope="col" className={th}>Contact</th>
                  <th scope="col" className={th}>Check</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={cx("[&:last-child>td]:border-0", r.errors.length > 0 && "bg-error-soft")}>
                    <td className={cx(td, "tabular text-fg-muted")}>{r.line}</td>
                    <td className={cx(td, "text-fg")}>{r.businessName || "—"}</td>
                    <td className={cx(td, "text-fg")}>{r.jurisdiction}</td>
                    <td className={cx(td, "text-fg-secondary")}>{[r.contactName, r.contactEmail].filter(Boolean).join(" · ")}</td>
                    <td className={td}>{r.errors.length ? <span className="text-error-text">{r.errors.join("; ")}</span> : r.duplicateOf ? <span className="text-warning-text">Similar to {r.duplicateOf}</span> : <span className="text-success-text">OK</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {dupes > 0 && (
            <Checkbox name="skipDuplicates" defaultSelected>
              Skip possible duplicates
            </Checkbox>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton pendingLabel="Importing…">Import {rows.length - errors} client{rows.length - errors === 1 ? "" : "s"}</SubmitButton>
            <Button variant="ghost" onPress={() => window.location.reload()}>
              Start again
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
