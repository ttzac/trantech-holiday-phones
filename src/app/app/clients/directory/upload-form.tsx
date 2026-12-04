"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { importDirectoryAction, type DirectoryImportState } from "./actions";

const n = (v: number) => v.toLocaleString("en-AU");

export function DirectoryUploadForm() {
  const [state, action] = useActionState(importDirectoryAction, undefined as DirectoryImportState);
  return (
    <form action={action} className="mt-3 flex flex-col gap-item">
      <input
        type="file"
        name="file"
        required
        accept=".ttdir"
        aria-label="Directory export file"
        className="block text-base text-fg-secondary file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-surface file:px-3 file:py-2 file:text-base file:font-medium file:text-fg file:shadow-button hover:file:bg-subtle"
      />
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton pendingLabel="Decrypting and importing…">Upload directory</SubmitButton>
      </div>
      {state?.error && <Alert tone="error" title={state.error} />}
      {state?.done && (
        <Alert tone="success" title={`Imported ${n(state.done.companies)} companies and ${n(state.done.contacts)} contacts`}>
          {n(state.done.added)} new, {n(state.done.updated)} updated{state.done.removed > 0 ? `, ${n(state.done.removed)} no longer in Autotask removed` : ""}. No clients were created.
        </Alert>
      )}
    </form>
  );
}
