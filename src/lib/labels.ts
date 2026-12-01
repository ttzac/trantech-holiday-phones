export type Tone = "neutral" | "info" | "progress" | "success" | "warning" | "danger";

export const RESPONSE_STATUS: Record<string, { label: string; tone: Tone }> = {
  awaiting_response: { label: "Awaiting response", tone: "neutral" },
  in_progress: { label: "Client filling in", tone: "info" },
  submitted: { label: "Submitted", tone: "progress" },
  amendment_requested: { label: "Changes requested", tone: "warning" },
  amended: { label: "Amended", tone: "progress" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};

export const IMPLEMENTATION_STATUS: Record<string, { label: string; tone: Tone; clientLabel: string }> = {
  not_started: { label: "Not started", tone: "neutral", clientLabel: "Not yet submitted" },
  awaiting_review: { label: "Awaiting review", tone: "warning", clientLabel: "Received — TranTech will review it" },
  awaiting_clarification: { label: "Needs client input", tone: "warning", clientLabel: "TranTech needs more detail from you" },
  ready_to_configure: { label: "Ready to configure", tone: "info", clientLabel: "Reviewed — scheduled for setup" },
  assigned: { label: "Assigned", tone: "info", clientLabel: "Reviewed — scheduled for setup" },
  configuration_in_progress: { label: "Configuring", tone: "progress", clientLabel: "Being set up" },
  configured: { label: "Configured in Maxo", tone: "progress", clientLabel: "Set up — being checked" },
  verified: { label: "Verified", tone: "success", clientLabel: "Set up and checked" },
  completed: { label: "Completed", tone: "success", clientLabel: "Set up and checked" },
  no_change_required: { label: "No change needed", tone: "success", clientLabel: "No changes needed" },
  cancelled: { label: "Cancelled", tone: "neutral", clientLabel: "Cancelled" },
};

export const INVITATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  not_sent: { label: "Not sent", tone: "neutral" },
  queued: { label: "Queued", tone: "info" },
  sent: { label: "Sent", tone: "info" },
  delivery_failed: { label: "Delivery failed", tone: "danger" },
  expired: { label: "Expired", tone: "neutral" },
  revoked: { label: "Revoked", tone: "neutral" },
};

export const CAMPAIGN_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "neutral" },
  scheduled: { label: "Scheduled", tone: "info" },
  active: { label: "Active", tone: "success" },
  paused: { label: "Reminders paused", tone: "warning" },
  closed: { label: "Closed", tone: "neutral" },
  archived: { label: "Archived", tone: "neutral" },
};

export const CAMPAIGN_KIND: Record<string, string> = {
  christmas: "Christmas & New Year",
  easter: "Easter",
  public_holiday: "Public holiday",
  shutdown: "Shutdown",
  custom: "Custom",
};

export const EMAIL_STATUS: Record<string, { label: string; tone: Tone }> = {
  queued: { label: "Queued", tone: "info" },
  sending: { label: "Sending", tone: "info" },
  sent: { label: "Sent", tone: "progress" },
  delivered: { label: "Delivered", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  bounced: { label: "Bounced", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  not_configured: { label: "Not sent — email not set up", tone: "warning" },
};

export const ROLE_LABEL: Record<string, string> = { admin: "Administrator", technician: "Technician", read_only: "Read-only" };

export const JURISDICTIONS = ["QLD", "NSW", "ACT", "VIC", "TAS", "SA", "NT", "WA"] as const;
export const JURISDICTION_NAME: Record<string, string> = {
  QLD: "Queensland",
  NSW: "New South Wales",
  ACT: "Australian Capital Territory",
  VIC: "Victoria",
  TAS: "Tasmania",
  SA: "South Australia",
  NT: "Northern Territory",
  WA: "Western Australia",
};
