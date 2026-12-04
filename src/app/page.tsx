import { PortalShell } from "@/components/portal/shell";
import { LinkButton } from "@/components/ui/link-button";

export default function Home() {
  return (
    <PortalShell>
      <h1 className="text-2xl font-semibold text-fg sm:text-3xl">Holiday phone arrangements</h1>
      <p className="mt-3 max-w-[54ch] text-lg text-fg-secondary">
        TranTech clients use this service to tell us how their phones should work over public holidays and shutdowns. If you&apos;ve received an email from us, open the personal link in that email to get started.
      </p>
      <p className="mt-10 flex items-center gap-1.5 text-sm text-fg-muted">
        TranTech staff:{" "}
        <LinkButton href="/staff/sign-in" size="sm">
          sign in
        </LinkButton>
      </p>
    </PortalShell>
  );
}
