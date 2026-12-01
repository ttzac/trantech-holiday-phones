"use client";

import { ArrowRight, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui";
import { formatDate } from "@/lib/time";

type Support = { companyName: string; supportEmail: string; supportPhone: string };
type Preview =
  | { state: "ok"; businessName: string; campaignName: string; responseDeadline: string | null; support: Support }
  | { state: "invalid" | "expired" | "revoked" | "closed"; support: Support; replaced?: boolean };

type View = { kind: "loading" } | { kind: "no-token" } | { kind: "error" } | { kind: "preview"; preview: Preview; token: string };

export function Landing() {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("k") ?? "";
    // Remove the token from the address bar and history straight away.
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
    if (!token) {
      // A refresh after the token was cleared: an existing session may still be valid.
      fetch("/api/portal/state", { cache: "no-store" })
        .then((r) => (r.ok ? router.replace("/portal") : setView({ kind: "no-token" })))
        .catch(() => setView({ kind: "no-token" }));
      return;
    }
    fetch("/api/portal/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setView({ kind: "preview", preview: (await r.json()) as Preview, token });
      })
      .catch(() => setView({ kind: "error" }));
  }, [router]);

  async function start(token: string) {
    setStarting(true);
    setStartError(null);
    try {
      const r = await fetch("/api/portal/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      if (!r.ok) throw new Error(String(r.status));
      router.replace("/portal");
    } catch {
      setStarting(false);
      setStartError("We couldn't open your request just now. Check your connection and try again.");
    }
  }

  if (view.kind === "loading") {
    return (
      <div aria-busy="true" aria-live="polite" className="animate-fade space-y-4">
        <span className="sr-only">Checking your link…</span>
        <div className="skeleton h-4 w-40" />
        <div className="skeleton h-8 w-80 max-w-full" />
        <div className="skeleton h-4 w-64" />
      </div>
    );
  }
  if (view.kind === "no-token") {
    return (
      <Message title="Open the link from your email" body="For your security, this page needs the personal link we emailed you. Open that email and select the button again." />
    );
  }
  if (view.kind === "error") {
    return <Message title="We couldn't check your link" body="This is usually a connection problem. Check you're online, then reload the page from your email link." />;
  }

  const { preview, token } = view;
  if (preview.state !== "ok") {
    const copy = {
      invalid: { title: "This link isn't valid", body: "It may have been copied incompletely. Open the link straight from your email, or contact us for a new one." },
      expired: { title: "This link has expired", body: "Contact us and we'll send you a new one." },
      revoked: { title: "This link is no longer active", body: preview.replaced ? "We've sent you a newer link. Use the most recent email from TranTech." : "Contact us if you still need to update your arrangements." },
      closed: { title: "This request is closed", body: "We're no longer collecting responses for this holiday period. Contact us if something needs to change." },
    }[preview.state];
    return <Message title={copy.title} body={copy.body} support={preview.support} />;
  }

  return (
    <div className="animate-rise">
      <p className="text-[14px] font-medium text-muted">{preview.businessName}</p>
      <h1 className="mt-2 text-[28px] leading-[1.15] text-ink sm:text-[32px]">{preview.campaignName}</h1>
      <p className="mt-4 max-w-[52ch] text-[16px] leading-relaxed text-ink-2">
        Tell us when you&apos;re closed, what callers should hear, and where calls should go. It takes about a minute, and your progress saves as you go.
      </p>
      {preview.responseDeadline && (
        <p className="mt-3 text-[15px] text-ink-2">
          Please reply by <strong className="font-semibold">{formatDate(preview.responseDeadline)}</strong>.
        </p>
      )}
      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="button" onClick={() => start(token)} disabled={starting} className={buttonClass("primary", "lg", "w-full sm:w-auto")}>
          {starting ? "Opening…" : "Continue"}
          {!starting && <ArrowRight size={18} strokeWidth={1.75} aria-hidden />}
        </button>
      </div>
      {startError && (
        <p role="alert" className="mt-4 text-[14px] text-danger">
          {startError}
        </p>
      )}
      <p className="mt-10 flex items-start gap-2 text-[13px] text-muted">
        <Lock size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
        This link is personal to {preview.businessName}. TranTech reviews every request before changing your phone system.
      </p>
    </div>
  );
}

function Message({ title, body, support }: { title: string; body: string; support?: Support }) {
  return (
    <div className="animate-rise">
      <h1 className="text-[24px] leading-tight text-ink">{title}</h1>
      <p className="mt-3 max-w-[52ch] text-[16px] leading-relaxed text-ink-2">{body}</p>
      {support && (
        <p className="mt-6 text-[15px] text-ink-2">
          {support.supportPhone && (
            <>
              Call{" "}
              <a className="link" href={`tel:${support.supportPhone.replace(/\s/g, "")}`}>
                {support.supportPhone}
              </a>{" "}
              or email{" "}
            </>
          )}
          {!support.supportPhone && "Email "}
          <a className="link" href={`mailto:${support.supportEmail}`}>
            {support.supportEmail}
          </a>
          .
        </p>
      )}
    </div>
  );
}
