"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { markSeenAction } from "@/app/app/requests/actions";
import { REQUEST_CHANGED_EVENT, type RequestChange } from "./shared";

/**
 * Shown at the top of a request when the client has sent something nobody on the team has opened
 * yet. Opening the request marks it seen for everyone, so the inbox chip and the sidebar count
 * clear, but the notice stays on screen for this visit so it can't be missed.
 */
export function ChangedNotice({ requestId, unseen, amended, revisionNumber, change }: { requestId: string; unseen: boolean; amended: boolean; revisionNumber: number; change: RequestChange }) {
  const [show] = useState(unseen);
  useEffect(() => {
    if (!unseen) return;
    void markSeenAction(requestId).then(() => window.dispatchEvent(new CustomEvent<RequestChange>(REQUEST_CHANGED_EVENT, { detail: change })));
    // Once per opened request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);
  if (!show) return null;
  return amended ? (
    <Alert tone="warning" title="The client changed this request">
      Revision {revisionNumber} replaces what they sent before. What changed is shown under the Request tab.
    </Alert>
  ) : (
    <Alert tone="info" title="New request from the client">
      This is the first time they&apos;ve sent it. Review it, then set it up.
    </Alert>
  );
}
