import "server-only";
import { env, turnstileMode } from "./env";
import { logError } from "./http";

export type CaptchaResult = "ok" | "failed" | "unavailable";

/**
 * Verifies a Cloudflare Turnstile response on the server. A token is single use and expires after
 * five minutes, so it only ever proves "a browser just passed the check".
 *
 * Fails closed: if Turnstile cannot be reached, or production has no keys, the answer is
 * "unavailable" and nothing proceeds. The only bypass is a local developer or test run.
 */
export async function verifyCaptcha(response: unknown, remoteIp: string | null): Promise<CaptchaResult> {
  const mode = turnstileMode();
  if (mode === "skipped") return "ok";
  if (mode === "unavailable") return "unavailable";
  if (typeof response !== "string" || response.length < 10 || response.length > 2048) return "failed";
  try {
    const form = new URLSearchParams({ secret: env().TURNSTILE_SECRET_KEY!, response });
    if (remoteIp) form.set("remoteip", remoteIp);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Turnstile returned ${res.status}`);
    const body = (await res.json()) as { success?: boolean };
    return body.success === true ? "ok" : "failed";
  } catch (e) {
    logError("turnstile.verify", e);
    return "unavailable";
  }
}

/** The public site key for the widget, or null when no check is shown (local development only). */
export function captchaSiteKey(): string | null {
  return turnstileMode() === "on" ? (env().TURNSTILE_SITE_KEY ?? null) : null;
}
