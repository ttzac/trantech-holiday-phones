import Link from "next/link";
import { PortalShell } from "@/components/portal/shell";

export default function Home() {
  return (
    <PortalShell>
      <h1 className="text-[28px] leading-tight text-ink">Holiday phone arrangements</h1>
      <p className="mt-3 max-w-[54ch] text-[16px] leading-relaxed text-ink-2">
        TranTech clients use this service to tell us how their phones should work over public holidays and shutdowns. If you&apos;ve received an email from us, open the personal link in that email to get started.
      </p>
      <p className="mt-10 text-[13px] text-muted">
        TranTech staff:{" "}
        <Link href="/staff/sign-in" className="link">
          sign in
        </Link>
      </p>
    </PortalShell>
  );
}
