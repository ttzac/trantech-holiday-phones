import type { Metadata } from "next";
import { PortalShell } from "@/components/portal/shell";
import { Landing } from "./landing";

export const metadata: Metadata = { title: "Your holiday phone arrangements" };

/**
 * Invitation links look like /r#k=<token>. The token lives in the URL fragment, which browsers
 * never send to servers, so it cannot appear in request logs, analytics or Referer headers.
 * Opening this page changes nothing; only pressing "Continue" starts a session.
 */
export default function InvitationPage() {
  return (
    <PortalShell>
      <Landing />
    </PortalShell>
  );
}
