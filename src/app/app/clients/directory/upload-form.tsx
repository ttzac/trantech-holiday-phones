"use client";

import { useActionState } from "react";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { importDirectoryAction, type DirectoryImportState } from "./actions";

const n = (v: number) => v.toLocaleString("en-AU");

export function DirectoryUploadForm() {
  const [state, action] = useActionState(importDirectoryAction, undefined as DirectoryImportState);
  return (
    <form action={action} className="mt-3 space-y-3">
      <input
        type="file"
        name="file"
        required
        accept=".ttdir"
        aria-label="Directory export file"
        className="block text-[13px] file:mr-3 file:rounded-[var(--radius-control)] file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-[13px]"
      />
      <SubmitButton pendingLabel="Decrypting and importing…">Upload directory</SubmitButton>
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      {state?.done && (
        <Notice tone="success" title={`Imported ${n(state.done.companies)} companies and ${n(state.done.contacts)} contacts`}>
          {n(state.done.added)} new, {n(state.done.updated)} updated{state.done.removed > 0 ? `, ${n(state.done.removed)} no longer in Autotask removed` : ""}. No clients were created.
        </Notice>
      )}
    </form>
  );
}
