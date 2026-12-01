"use client";

import Link from "next/link";
import { useActionState } from "react";
import { buttonClass, cx, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { importAction, type ImportState } from "../actions";

export function ImportForm() {
  const [state, action] = useActionState(importAction, undefined as ImportState);

  if (state?.done) {
    return (
      <Notice tone="success" className="mt-6" title={`Imported ${state.done.imported} client${state.done.imported === 1 ? "" : "s"}`}>
        {state.done.skipped > 0 && <p>{state.done.skipped} row(s) were skipped.</p>}
        <Link href="/app/clients" className={buttonClass("secondary", "sm", "mt-3")}>
          View clients
        </Link>
      </Notice>
    );
  }

  const rows = state?.rows ?? [];
  const errors = rows.filter((r) => r.errors.length).length;
  const dupes = rows.filter((r) => !r.errors.length && r.duplicateOf).length;

  return (
    <div className="mt-6 space-y-6">
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      {!rows.length ? (
        <form action={action} className="space-y-4">
          <input type="hidden" name="op" value="preview" />
          <input type="file" name="file" accept=".csv,text/csv" aria-label="CSV file" className="block text-[13px] file:mr-3 file:rounded-[var(--radius-control)] file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-[13px]" />
          <p className="text-[12px] text-muted">Or paste CSV text:</p>
          <textarea name="csv" aria-label="CSV text" className="control min-h-[140px] font-mono text-[12px]" placeholder={"business_name,state,contact_name,contact_email\nExample Pty Ltd,QLD,Sam Smith,sam@example.com"} />
          <SubmitButton pendingLabel="Checking…">Preview import</SubmitButton>
        </form>
      ) : (
        <form action={action} className="space-y-4">
          <input type="hidden" name="op" value="commit" />
          <input type="hidden" name="csv" value={state?.csv ?? ""} />
          <p className="text-[14px] text-ink">
            {rows.length} row{rows.length === 1 ? "" : "s"} · <span className="text-success">{rows.length - errors - dupes} ready</span>
            {dupes > 0 && <span className="text-warning"> · {dupes} possible duplicate{dupes === 1 ? "" : "s"}</span>}
            {errors > 0 && <span className="text-danger"> · {errors} with errors (won&apos;t be imported)</span>}
          </p>
          <div className="max-h-[420px] overflow-auto rounded-[var(--radius-card)] border border-line">
            <table className="w-full min-w-[760px] text-left text-[12px]">
              <thead className="sticky top-0 bg-sunken text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Line</th>
                  <th className="px-3 py-2 font-medium">Business</th>
                  <th className="px-3 py-2 font-medium">State</th>
                  <th className="px-3 py-2 font-medium">Contact</th>
                  <th className="px-3 py-2 font-medium">Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.line} className={cx(r.errors.length > 0 && "bg-danger-soft")}>
                    <td className="tabular px-3 py-1.5 text-muted">{r.line}</td>
                    <td className="px-3 py-1.5 text-ink">{r.businessName || "—"}</td>
                    <td className="px-3 py-1.5">{r.jurisdiction}</td>
                    <td className="px-3 py-1.5 text-ink-2">{[r.contactName, r.contactEmail].filter(Boolean).join(" · ")}</td>
                    <td className="px-3 py-1.5">{r.errors.length ? <span className="text-danger">{r.errors.join("; ")}</span> : r.duplicateOf ? <span className="text-warning">Similar to {r.duplicateOf}</span> : <span className="text-success">OK</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {dupes > 0 && (
            <label className="flex items-center gap-2 text-[13px] text-ink-2">
              <input type="checkbox" name="skipDuplicates" defaultChecked /> Skip possible duplicates
            </label>
          )}
          <div className="flex gap-2">
            <SubmitButton pendingLabel="Importing…">Import {rows.length - errors} client{rows.length - errors === 1 ? "" : "s"}</SubmitButton>
            <button type="button" className={buttonClass("ghost")} onClick={() => window.location.reload()}>
              Start again
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
