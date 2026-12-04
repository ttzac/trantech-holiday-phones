"use client";

import { UserRound } from "lucide-react";
import { useState } from "react";
import { assignAction } from "@/app/app/requests/actions";
import { Select } from "@/components/ui/select";
import { useRunAction } from "./use-run-action";

/** Who's on it. Saves as soon as a technician is chosen; read-only text when the person can't assign. */
export function TechnicianAssignment({
  requestId,
  assignedTo,
  technicians,
  meId,
  editable,
}: {
  requestId: string;
  assignedTo: string | null;
  technicians: { id: string; fullName: string }[];
  meId: string;
  editable: boolean;
}) {
  const [value, setValue] = useState(assignedTo ?? "");
  const { run, pending } = useRunAction();
  const name = technicians.find((t) => t.id === assignedTo)?.fullName;

  if (!editable) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-fg-secondary">
        <UserRound aria-hidden className="size-3.5" />
        {name ?? "Unassigned"}
      </span>
    );
  }
  return (
    <Select
      aria-label="Assigned technician"
      size="sm"
      icon={<UserRound aria-hidden />}
      value={value}
      isDisabled={pending}
      className="w-48"
      options={[{ value: "", label: "Unassigned" }, ...technicians.map((t) => ({ value: t.id, label: t.fullName + (t.id === meId ? " (me)" : "") }))]}
      onChange={async (next) => {
        const prev = value;
        setValue(next);
        const res = await run("assign", assignAction, { id: requestId, assignee: next }, { success: next ? "Assigned." : "Unassigned." });
        if (res?.error) setValue(prev);
      }}
    />
  );
}
