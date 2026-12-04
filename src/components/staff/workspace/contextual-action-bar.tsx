"use client";

import { MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { transitionAction } from "@/app/app/requests/actions";
import { Button } from "@/components/ui/button";
import { planActions, type BarAction } from "@/lib/staff/workflow";
import { ClientQuestionDialog } from "./client-question-dialog";
import { ConfirmActionDialog } from "./confirm-action-dialog";
import { useRunAction } from "./use-run-action";
import { WorkflowStepper } from "./workflow-stepper";

/**
 * Persistent bar at the bottom of the detail pane: where the request is (stepper), and the one thing to do
 * next. Every action maps onto an existing backend transition; the database guard has the last word.
 */
export function ContextualActionBar({
  requestId,
  implementationStatus,
  responseStatus,
  step,
  hasDraft,
  operation,
  checklistPending,
  checklistTotal,
  canOperate,
  clarificationMessage,
  activeTab,
  onTab,
}: {
  requestId: string;
  implementationStatus: string;
  responseStatus: string;
  step: number;
  hasDraft: boolean;
  operation: string | null;
  checklistPending: number;
  checklistTotal: number;
  canOperate: boolean;
  clarificationMessage: string | null;
  activeTab: string;
  onTab: (tab: string) => void;
}) {
  const { run, pending, busyId } = useRunAction();
  const [question, setQuestion] = useState<"ask" | "view" | null>(null);
  const [confirm, setConfirm] = useState<Extract<BarAction, { kind: "transition" }> | null>(null);

  const plan = planActions({ implementationStatus, responseStatus, hasDraft, operation, checklistPending, checklistTotal, activeTab });
  // Read-only staff can look (tabs, the question), never change anything.
  const allowed = (a: BarAction) => canOperate || a.kind === "tab" || (a.kind === "question" && a.mode === "view");
  const primary = plan.primary && allowed(plan.primary) ? plan.primary : null;
  const secondary = plan.secondary.filter(allowed);
  const hint = !canOperate && plan.primary && !primary ? "You have view-only access." : plan.hint;

  async function perform(a: BarAction) {
    if (pending) return;
    switch (a.kind) {
      case "tab":
        return onTab(a.tab);
      case "question":
        return setQuestion(a.mode);
      case "accept": {
        const first = await run(a.id, transitionAction, { id: requestId, to: "ready_to_configure" });
        if (first?.error) return;
        const second = await run(a.id, transitionAction, { id: requestId, to: "configuration_in_progress" }, { success: "Accepted. Setup has started." });
        if (!second?.error) onTab("setup");
        return;
      }
      case "transition": {
        if (a.confirm) return setConfirm(a);
        const res = await run(a.id, transitionAction, { id: requestId, to: a.to }, { success: successFor(a.to) });
        if (!res?.error && a.to === "configuration_in_progress") onTab("setup");
        return;
      }
    }
  }

  const button = (a: BarAction, variant: "primary" | "secondary") => (
    <Button
      key={a.id}
      variant={variant}
      size="md"
      isPending={busyId === a.id}
      isDisabled={pending && busyId !== a.id}
      leadingIcon={a.kind === "question" && a.mode === "ask" ? <MessageCircleQuestion aria-hidden /> : undefined}
      onPress={() => perform(a)}
    >
      {a.label}
    </Button>
  );

  return (
    <>
      <div role="region" aria-label="Next step" className="shrink-0 border-t border-line bg-surface px-4 py-3 shadow-[0_-4px_16px_-12px_rgba(16,18,36,0.25)] sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-0 flex-col gap-1">
            <WorkflowStepper step={step} />
            {hint && <p className="text-sm text-fg-muted">{hint}</p>}
          </div>
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            {secondary.map((a) => button(a, "secondary"))}
            {primary && button(primary, "primary")}
          </div>
        </div>
      </div>

      <ClientQuestionDialog requestId={requestId} mode={question ?? "view"} isOpen={question !== null} onOpenChange={(o) => !o && setQuestion(null)} existingQuestion={clarificationMessage} />

      <ConfirmActionDialog
        isOpen={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.confirm?.title ?? ""}
        description={confirm?.confirm?.description ?? ""}
        confirmLabel={confirm?.confirm?.confirmLabel ?? "Confirm"}
        onConfirm={async () => {
          if (!confirm) return null;
          const res = await run(confirm.id, transitionAction, { id: requestId, to: confirm.to }, { success: successFor(confirm.to) });
          return res?.error ?? null;
        }}
      />
    </>
  );
}

function successFor(to: string): string {
  switch (to) {
    case "configuration_in_progress":
      return "Setup started.";
    case "configured":
      return "Marked configured in Maxo.";
    case "verified":
      return "Configuration verified.";
    case "completed":
      return "Completed. The client has been emailed.";
    case "no_change_required":
      return "Closed. No change needed.";
    default:
      return "Updated.";
  }
}
