import type { Draft } from "../portal/schema";

export type ChecklistTemplateItem = { key: string; label: string; applicable: boolean };

/** Configuration checklist for one revision. Items that don't apply start as "not applicable". */
export function checklistFor(draft: Draft): ChecklistTemplateItem[] {
  const changing = draft.operation !== "normal";
  const opt = draft.callOption;
  const greeting = changing && (opt === "greeting_voicemail" || opt === "greeting_only" || opt === "message_disconnect" || opt === "forward");
  return [
    { key: "request_reviewed", label: "Client request reviewed", applicable: true },
    { key: "system_identified", label: "Correct Maxo phone system identified", applicable: true },
    { key: "forwarding_verified_with_client", label: "Forwarding destination confirmed with the client on a known contact number", applicable: changing && opt === "forward" },
    { key: "schedule_configured", label: "Holiday schedule configured", applicable: changing },
    { key: "greeting_updated", label: "Greeting uploaded or updated", applicable: greeting },
    { key: "voicemail_configured", label: "Voicemail configured", applicable: changing && opt === "greeting_voicemail" },
    { key: "forwarding_configured", label: "Call forwarding configured", applicable: changing && opt === "forward" },
    { key: "routing_configured", label: "Call routing configured", applicable: changing },
    { key: "restore_configured", label: "Return to normal operation configured", applicable: changing },
    { key: "configuration_verified", label: "Configuration verified", applicable: true },
  ];
}

export const CHECKLIST_VERIFY_KEY = "configuration_verified";
