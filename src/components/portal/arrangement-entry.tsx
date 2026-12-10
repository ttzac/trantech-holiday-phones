import { Alert } from "@/components/ui/alert";

/**
 * The single place the future arrangement workflow plugs into the customer portal.
 *
 * While the legacy workflow is retired (see docs/ux-rebuild-foundation.md) this only tells the customer
 * the truth: nothing here creates or changes an arrangement. The replacement journey should be mounted
 * here, and be reached from nowhere else, so the portal never again has competing entry points.
 */
export function ArrangementEntry({ support }: { support: { supportEmail: string; supportPhone: string } }) {
  const contact = [support.supportPhone, support.supportEmail].filter(Boolean).join(" or ");
  return (
    <Alert tone="info" title="Changing holiday phone arrangements is temporarily unavailable" className="mb-6">
      <p>
        You can still see your calendar and any requests you have already sent.
        {contact && <> To arrange a change now, contact TranTech on {contact}.</>}
      </p>
    </Alert>
  );
}
