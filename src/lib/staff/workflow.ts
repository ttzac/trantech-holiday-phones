import { IMPLEMENTATION_STATUS, RESPONSE_STATUS, type Tone } from "../labels";

/**
 * Presentation of the EXISTING backend statuses. Nothing here is stored or invented: every stage and action
 * maps straight onto `implementation_status` / `response_status` and the transitions the database allows
 * (`app.requests_guard`). Safe to import from client components.
 */

export type Stage = "review" | "client" | "configure" | "verify" | "complete" | "closed";
export const STEPS = ["Review", "Configure", "Verify", "Complete"] as const;

export type RequestStatusView = {
  stage: Stage;
  /** The one status shown for the request, everywhere. */
  label: string;
  tone: Tone;
  /** Short qualifier shown beside the label in the detail pane, never a second status. */
  detail: string | null;
  /** Index of the current step in STEPS; STEPS.length means every step is done. -1 when the stepper doesn't apply. */
  step: number;
};

/** Collapses the two backend tracks into the single status staff see. */
export function deriveStatus(implementationStatus: string, responseStatus: string): RequestStatusView {
  const impl = IMPLEMENTATION_STATUS[implementationStatus];
  const resp = RESPONSE_STATUS[responseStatus];
  switch (implementationStatus) {
    case "not_started":
      return { stage: "client", label: "Awaiting client", tone: "neutral", detail: responseStatus === "in_progress" ? "Client is filling it in" : "Not submitted yet", step: -1 };
    case "awaiting_clarification":
      return { stage: "client", label: "Awaiting client", tone: "warning", detail: "Question sent", step: 0 };
    case "awaiting_review":
      return { stage: "review", label: "Awaiting review", tone: "warning", detail: responseStatus === "amended" ? "Amended by client" : null, step: 0 };
    case "ready_to_configure":
    case "assigned":
      return { stage: "configure", label: impl?.label ?? "Ready to configure", tone: "info", detail: null, step: 1 };
    case "configuration_in_progress":
      return { stage: "configure", label: "Configuring", tone: "progress", detail: null, step: 1 };
    case "configured":
      return { stage: "verify", label: "Awaiting verification", tone: "progress", detail: "Configured in Maxo", step: 2 };
    case "verified":
      return { stage: "complete", label: "Verified", tone: "success", detail: "Ready to complete", step: 3 };
    case "completed":
      return { stage: "closed", label: "Completed", tone: "success", detail: null, step: STEPS.length };
    case "no_change_required":
      return { stage: "closed", label: "No change needed", tone: "success", detail: null, step: STEPS.length };
    case "cancelled":
      return { stage: "closed", label: "Cancelled", tone: "neutral", detail: null, step: -1 };
    default:
      return { stage: "review", label: impl?.label ?? resp?.label ?? implementationStatus, tone: impl?.tone ?? "neutral", detail: null, step: -1 };
  }
}

export type BarAction =
  | { id: string; kind: "transition"; to: string; label: string; pendingLabel: string; confirm?: { title: string; description: string; confirmLabel: string } }
  /** Accept, then start configuring (two real transitions, run in order). */
  | { id: string; kind: "accept"; label: string; pendingLabel: string }
  | { id: string; kind: "question"; label: string; mode: "ask" | "view" }
  | { id: string; kind: "tab"; tab: "setup" | "request"; label: string };

export type BarPlan = { primary: BarAction | null; secondary: BarAction[]; hint: string | null };

/** The action bar for a state: one dominant primary action and, at most, a couple of quieter ones. */
export function planActions(input: {
  implementationStatus: string;
  responseStatus: string;
  hasDraft: boolean;
  operation: string | null;
  checklistPending: number;
  checklistTotal: number;
  activeTab: string;
}): BarPlan {
  const { implementationStatus: s, hasDraft, operation, checklistPending, checklistTotal, activeTab } = input;
  if (!hasDraft && s !== "completed" && s !== "cancelled" && s !== "no_change_required") {
    return { primary: null, secondary: [], hint: "Waiting for the client to submit their request." };
  }
  switch (s) {
    case "awaiting_review":
      return {
        primary: operation === "normal"
          ? { id: "no-change", kind: "transition", to: "no_change_required", label: "No change needed", pendingLabel: "Updating…" }
          : { id: "accept", kind: "accept", label: "Accept & configure", pendingLabel: "Accepting…" },
        secondary: [
          { id: "ask", kind: "question", label: "Ask a question", mode: "ask" },
          ...(operation === "normal" ? [] : []),
        ],
        hint: operation === "normal" ? "The client says they are open as normal." : null,
      };
    case "awaiting_clarification":
      return {
        primary: { id: "view-question", kind: "question", label: "View question", mode: "view" },
        secondary: [{ id: "clarified", kind: "transition", to: "ready_to_configure", label: "Clarified — ready to configure", pendingLabel: "Updating…" }],
        hint: "Waiting for the client to answer.",
      };
    case "ready_to_configure":
    case "assigned":
      return {
        primary: { id: "start", kind: "transition", to: "configuration_in_progress", label: "Start setup", pendingLabel: "Starting…" },
        secondary: [],
        hint: null,
      };
    case "configuration_in_progress": {
      const hint = checklistTotal ? (checklistPending === 0 ? "Every step is ticked." : `${checklistTotal - checklistPending} of ${checklistTotal} steps done`) : null;
      return {
        primary:
          activeTab === "setup"
            ? { id: "configured", kind: "transition", to: "configured", label: "Mark configured in Maxo", pendingLabel: "Updating…" }
            : { id: "continue", kind: "tab", tab: "setup", label: "Continue setup" },
        secondary: [],
        hint,
      };
    }
    case "configured":
      return {
        primary: { id: "verified", kind: "transition", to: "verified", label: "Verify configuration", pendingLabel: "Verifying…" },
        secondary: [{ id: "back", kind: "transition", to: "configuration_in_progress", label: "Back to configuring", pendingLabel: "Updating…" }],
        hint: "Check every item on the Setup tab before verifying.",
      };
    case "verified":
      return {
        primary: {
          id: "complete",
          kind: "transition",
          to: "completed",
          label: "Complete and notify client",
          pendingLabel: "Completing…",
          confirm: { title: "Complete this request?", description: "The client receives an email confirming their arrangements are in place.", confirmLabel: "Complete and notify" },
        },
        secondary: [{ id: "back", kind: "transition", to: "configuration_in_progress", label: "Back to configuring", pendingLabel: "Updating…" }],
        hint: null,
      };
    case "completed":
      return { primary: { id: "summary", kind: "tab", tab: "request", label: "View summary" }, secondary: [], hint: null };
    case "no_change_required":
      return { primary: { id: "summary", kind: "tab", tab: "request", label: "View summary" }, secondary: [], hint: null };
    default:
      return { primary: null, secondary: [], hint: s === "cancelled" ? "This request was cancelled. Reopen it from the menu if that was a mistake." : null };
  }
}
