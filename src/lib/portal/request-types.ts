import type { Draft } from "./schema";

/**
 * One request as the client sees it in "My requests" / "Request history". Plain data only (safe to
 * import in client components). Built server-side by `loadRequestRows` in `requests.ts`, strictly
 * scoped to the session's client, and never includes staff notes, tickets or internal ids.
 */
export type PortalRequestRow = {
  /** Public reference, e.g. "TT-XXXX". The only identifier shown to or used by the browser. */
  reference: string;
  campaignName: string;
  campaignKind: string;
  campaignPeriodStart: string;
  campaignPeriodEnd: string;
  /** True for the request this session belongs to (the only one that can be edited here). */
  current: boolean;
  responseStatus: string;
  implementationStatus: string;
  /** ISO instant of the latest submission, or null if never submitted. */
  submittedAt: string | null;
  revisionNumber: number | null;
  /** The latest SUBMITTED payload. Null when nothing has been submitted. For `current`, the workspace overlays the live draft separately. */
  submittedDraft: Draft | null;
  timezone: string;
};

export type ArrangementStatus = "draft" | "requested" | "confirmed";
