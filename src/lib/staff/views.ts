/** Client-safe copy of the inbox view ids and labels (the server list in `requests.ts` is server-only). */
export const REQUEST_VIEW_LABELS = {
  all: "All",
  mine: "My work",
  review: "Awaiting review",
  client: "Awaiting client",
  ready: "Ready to configure",
  upcoming: "Closing soon",
  configured: "Configured",
  completed: "Completed",
} as const;
export type RequestViewId = keyof typeof REQUEST_VIEW_LABELS;
export const isRequestView = (v: string | null | undefined): v is RequestViewId => Boolean(v && v in REQUEST_VIEW_LABELS);

const TYPE_LABEL: Record<string, string> = { normal: "Open as normal", closed: "Closure", reduced: "Reduced hours", custom: "Custom schedule" };
export function requestTypeLabel(operation: string | null): string {
  return operation ? (TYPE_LABEL[operation] ?? operation) : "Not submitted";
}
