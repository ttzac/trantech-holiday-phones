"use client";

import { Ellipsis, MessageCircleQuestion } from "lucide-react";
import { useState } from "react";
import { transitionAction } from "@/app/app/requests/actions";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuItem, MenuTrigger } from "@/components/ui/menu";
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
  // Completion is only possible once verified (the database enforces it); say so instead of hiding it.
  const completeBlocked = canOperate && hasDraft && operation !== "normal" && ["awaiting_review", "ready_to_configure", "assigned", "configuration_in_progress", "configured"].includes(implementationStatus);
  const completeReason = implementationStatus === "configured" ? "Verify the configuration first." : implementationStatus === "configuration_in_progress" ? "Verify the configuration first. Finish the checklist and mark it configured, then verify." : "Verify the configuration first. Review, configure and verify before completing.";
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

  const button = (a: BarAction, variant: "primary" | "secondary", className?: string) => (
    <Button
      key={a.id}
      variant={variant}
      size="md"
      className={className}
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
      <div role="region" aria-label="Next step" className="shrink-0 border-t border-line bg-surface px-4 py-2 shadow-[0_-4px_16px_-12px_rgba(16,18,36,0.25)] sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-x-4">
            <WorkflowStepper step={step} className="shrink-0" />
            {hint && <p className="hidden min-w-0 truncate text-sm text-fg-muted lg:block">{hint}</p>}
          </div>
          <div className="flex shrink-0 items-center justify-end gap-2">
            {secondary.map((a) => button(a, "secondary", "max-sm:hidden"))}
            {secondary.length > 0 && (
              <MenuTrigger>
                <IconButton variant="ghost" size="sm" aria-label="More next-step actions" className="sm:hidden">
                  <Ellipsis />
                </IconButton>
                <Menu onAction={(key) => { const a = secondary.find((x) => x.id === key); if (a) void perform(a); }}>
                  {secondary.map((a) => (
                    <MenuItem key={a.id} id={a.id} textValue={a.label}>
                      {a.label}
                    </MenuItem>
                  ))}
                </Menu>
              </MenuTrigger>
            )}
            {completeBlocked && (
              <span title={completeReason} className="max-sm:hidden">
                <Button variant="secondary" size="md" isDisabled aria-describedby="complete-blocked-reason">
                  Complete and notify client
                </Button>
                <span id="complete-blocked-reason" className="sr-only">{completeReason}</span>
              </span>
            )}
            {primary && button(primary, "primary")}
          </div>
        </div>
        {hint && <p className="mt-1 truncate text-xs text-fg-muted lg:hidden">{hint}</p>}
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
