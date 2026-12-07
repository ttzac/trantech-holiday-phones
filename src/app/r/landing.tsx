"use client";

import { ArrowRight, Lock, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/time";
import { Turnstile } from "./turnstile";

type Support = { companyName: string; supportEmail: string; supportPhone: string };
type ClosedState = "invalid" | "expired" | "revoked" | "closed";
type Preview =
  | { state: "ok"; businessName: string; campaignName: string; responseDeadline: string | null; support: Support; captchaSiteKey: string | null; verificationAvailable: boolean }
  | { state: ClosedState; support: Support; replaced?: boolean };

type View = { kind: "loading" } | { kind: "no-token" } | { kind: "error" } | { kind: "preview"; preview: Preview; token: string; intent: "normal" | "change" | null };
type Phase = { kind: "gate" } | { kind: "code"; challengeId: string; sentTo: string } | { kind: "no-email" };

type SendReply = { ok?: boolean; reason?: string; state?: ClosedState; challengeId?: string; sentTo?: string; retryAfterSeconds?: number; resendInSeconds?: number };
type ConfirmReply = { ok?: boolean; reason?: string; state?: ClosedState; attemptsLeft?: number };

/**
 * Opening the portal takes two steps, so a forwarded or leaked link is not enough on its own:
 *  1. pass a Cloudflare Turnstile check, which makes us email a 6-digit code to the address the
 *     invitation was sent to;
 *  2. enter that code. Only a correct code starts a session.
 */
export function Landing() {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [phase, setPhase] = useState<Phase>({ kind: "gate" });
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaBroken, setCaptchaBroken] = useState(false);
  const [widgetKey, setWidgetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("k") ?? "";
    // Which button in the email they pressed. Only a hint for the next screen; nothing is saved by it.
    const answer = params.get("a");
    const intent = answer === "normal" || answer === "change" ? answer : null;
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
        setView({ kind: "preview", preview: (await r.json()) as Preview, token, intent });
      })
      .catch(() => setView({ kind: "error" }));
  }, [router]);

  // Counts down until a new code may be requested.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const post = (path: string, body: unknown) =>
    fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });

  /** The server says the link itself is no longer usable: show the matching message. */
  function showClosed(state: ClosedState) {
    setView((v) => (v.kind === "preview" ? { ...v, preview: { state, support: v.preview.support } } : v));
  }

  /** A Turnstile token is single use, so every request needs a fresh check. */
  function resetCaptcha() {
    setCaptcha(null);
    setWidgetKey((k) => k + 1);
  }

  async function sendCode(token: string) {
    setBusy(true);
    setNotice(null);
    try {
      const r = await post("/api/portal/verify/send", { token, captcha });
      const body = (await r.json().catch(() => ({}))) as SendReply;
      resetCaptcha();
      if (r.ok && body.ok && body.challengeId) {
        setPhase({ kind: "code", challengeId: body.challengeId, sentTo: body.sentTo ?? "your email address" });
        setCode("");
        setCooldown(body.resendInSeconds ?? 45);
      } else if (body.reason === "state" && body.state) {
        showClosed(body.state);
      } else if (body.reason === "no_email") {
        setPhase({ kind: "no-email" });
      } else if (body.reason === "wait") {
        setCooldown(body.retryAfterSeconds ?? 45);
        setNotice("A code was only just sent. Please wait a moment before asking for another.");
      } else if (body.reason === "too_many" || r.status === 429) {
        setNotice("Too many codes have been requested. Please try again in a little while, or contact us.");
      } else if (body.reason === "captcha_failed") {
        setNotice("We couldn't confirm you're human. Please try the check again.");
      } else if (body.reason === "captcha_unavailable") {
        setNotice("The security check isn't available right now. Please try again shortly, or contact us.");
      } else {
        setNotice("We couldn't send a code just now. Check your connection and try again.");
      }
    } catch {
      resetCaptcha();
      setNotice("We couldn't send a code just now. Check your connection and try again.");
    }
    setBusy(false);
  }

  async function confirm(token: string, challengeId: string) {
    if (!/^\d{6}$/.test(code)) {
      setNotice("Enter the 6-digit code from your email.");
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const r = await post("/api/portal/verify/confirm", { token, challengeId, code });
      const body = (await r.json().catch(() => ({}))) as ConfirmReply;
      if (r.ok && body.ok) {
        const answered = view.kind === "preview" ? view.intent : null;
        router.replace(answered ? `/portal?intent=${answered}` : "/portal");
        return; // stay busy while the portal loads
      }
      if (body.reason === "wrong") {
        setNotice(`That code isn't right. ${body.attemptsLeft} ${body.attemptsLeft === 1 ? "try" : "tries"} left.`);
        setCode("");
      } else if (body.reason === "state" && body.state) {
        showClosed(body.state);
      } else if (body.reason === "locked" || body.reason === "expired") {
        setPhase({ kind: "gate" });
        setNotice(body.reason === "expired" ? "That code has expired. Request a new one to continue." : "That code can't be used any more. Request a new one to continue.");
      } else if (r.status === 429) {
        setNotice("Too many attempts. Please wait a few minutes and try again.");
      } else {
        setNotice("We couldn't check that code just now. Check your connection and try again.");
      }
    } catch {
      setNotice("We couldn't check that code just now. Check your connection and try again.");
    }
    setBusy(false);
  }

  if (view.kind === "loading") {
    return (
      <div aria-busy="true" aria-live="polite" className="space-y-4">
        <span className="sr-only">Checking your link…</span>
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-4 w-64" />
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

  const { preview, token, intent } = view;
  if (preview.state !== "ok") {
    const copy = {
      invalid: { title: "This link isn't valid", body: "It may have been copied incompletely. Open the link straight from your email, or contact us for a new one." },
      expired: { title: "This link has expired", body: "Contact us and we'll send you a new one." },
      revoked: { title: "This link is no longer active", body: preview.replaced ? "We've sent you a newer link. Use the most recent email from TranTech." : "Contact us if you still need to update your arrangements." },
      closed: { title: "This request is closed", body: "We're no longer collecting responses for this holiday period. Contact us if something needs to change." },
    }[preview.state];
    return <Message title={copy.title} body={copy.body} support={preview.support} />;
  }

  if (!preview.verificationAvailable) {
    return <Message title="We can't open this page right now" body="The security check for this page isn't available at the moment. Please try again shortly, or contact us." support={preview.support} />;
  }
  if (phase.kind === "no-email") {
    return (
      <Message
        title="We can't send you a code"
        body={`We don't have an email address on file for ${preview.businessName}'s link, so we can't send the code that unlocks it. Please contact us and we'll sort it out.`}
        support={preview.support}
      />
    );
  }

  const siteKey = preview.captchaSiteKey;
  const checkReady = siteKey ? Boolean(captcha) : true;

  return (
    <div>
      <p className="text-base font-medium text-fg-secondary">{preview.businessName}</p>
      <h1 className="mt-2 text-2xl font-semibold text-fg sm:text-3xl">{preview.campaignName}</h1>
      <p className="mt-4 max-w-[52ch] text-lg text-fg-secondary">
        {intent === "normal"
          ? "You're letting us know nothing needs to change. We'll check it's you, then you can confirm with one more tap."
          : "Tell us when you're closed, what callers should hear, and where calls should go. It takes about a minute, and your progress saves as you go."}
      </p>
      {preview.responseDeadline && (
        <p className="mt-3 text-base text-fg-secondary">
          Please reply by <strong className="font-semibold text-fg">{formatDate(preview.responseDeadline)}</strong>.
        </p>
      )}

      {phase.kind === "gate" ? (
        <section aria-labelledby="verify-heading" className="mt-8 max-w-[52ch]">
          <h2 id="verify-heading" className="text-lg font-semibold text-fg">First, let&apos;s confirm it&apos;s you</h2>
          <p className="mt-2 text-base text-fg-secondary">For your security, we&apos;ll email a 6-digit code to the person this link was sent to.</p>
          {siteKey && (
            <div className="mt-4">
              <Turnstile key={widgetKey} siteKey={siteKey} onToken={setCaptcha} onUnavailable={() => setCaptchaBroken(true)} />
            </div>
          )}
          {captchaBroken && (
            <Alert tone="error" title="The security check couldn't load" className="mt-4">
              Check your connection, turn off any content blockers for this page, and reload.
            </Alert>
          )}
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button
              variant="primary"
              size="lg"
              className="w-full sm:w-auto"
              onPress={() => sendCode(token)}
              isDisabled={busy || !checkReady || cooldown > 0}
              isPending={busy}
              leadingIcon={!busy ? <Mail aria-hidden /> : undefined}
            >
              {busy ? "Sending…" : cooldown > 0 ? `Email me a code (${cooldown}s)` : "Email me a code"}
            </Button>
          </div>
        </section>
      ) : (
        <form
          className="mt-8 max-w-[52ch]"
          onSubmit={(e) => {
            e.preventDefault();
            void confirm(token, phase.challengeId);
          }}
        >
          <h2 className="text-lg font-semibold text-fg">Check your email</h2>
          <p className="mt-2 text-base text-fg-secondary">
            We&apos;ve sent a 6-digit code to <strong className="font-semibold text-fg">{phase.sentTo}</strong>. It can take a minute to arrive, and it expires in 10 minutes.
          </p>
          <Input
            className="mt-4 max-w-[16rem]"
            label="Verification code"
            value={code}
            onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            isDisabled={busy}
            inputClassName="font-mono text-xl tracking-[0.35em]"
          />
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button type="submit" variant="primary" size="lg" className="w-full sm:w-auto" isDisabled={busy || code.length !== 6} isPending={busy} trailingIcon={!busy ? <ArrowRight aria-hidden /> : undefined}>
              {busy ? "Checking…" : "Continue"}
            </Button>
          </div>
          <div className="mt-6 border-t border-border pt-4">
            <p className="text-base text-fg-secondary">Didn&apos;t get it? Check your spam folder, or send a new code.</p>
            {siteKey && (
              <div className="mt-3">
                <Turnstile key={widgetKey} siteKey={siteKey} onToken={setCaptcha} onUnavailable={() => setCaptchaBroken(true)} />
              </div>
            )}
            <Button className="mt-3" variant="secondary" onPress={() => sendCode(token)} isDisabled={busy || !checkReady || cooldown > 0}>
              {cooldown > 0 ? `Send a new code (${cooldown}s)` : "Send a new code"}
            </Button>
          </div>
        </form>
      )}
      {notice && <Alert tone="error" title={notice} className="mt-4 max-w-[52ch]" />}
      <p className="mt-10 flex items-start gap-2 text-sm text-fg-muted">
        <Lock size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
        This link is personal to {preview.businessName}. TranTech reviews every request before changing your phone system.
      </p>
    </div>
  );
}

function Message({ title, body, support }: { title: string; body: string; support?: Support }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold text-fg">{title}</h1>
      <p className="mt-3 max-w-[52ch] text-lg text-fg-secondary">{body}</p>
      {support && (
        <p className="mt-6 flex flex-wrap items-center gap-x-1.5 text-base text-fg-secondary">
          {support.supportPhone ? (
            <>
              <span>Call</span>
              <LinkButton href={`tel:${support.supportPhone.replace(/s/g, "")}`}>{support.supportPhone}</LinkButton>
              <span>or email</span>
            </>
          ) : (
            <span>Email</span>
          )}
          <LinkButton href={`mailto:${support.supportEmail}`}>{support.supportEmail}</LinkButton>
          <span>.</span>
        </p>
      )}
    </div>
  );
}
