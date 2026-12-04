import type { NextRequest } from "next/server";
import { dispatchOutboxSoon } from "@/lib/email/dispatch";
import { guardJsonPost, json, logError } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { requestCode } from "@/lib/portal/verification";
import { verifyCaptcha } from "@/lib/turnstile";

/**
 * Step 1 of opening the portal: pass the bot check, then we email a one-time code to the address the
 * invitation was sent to. Nothing about the request changes here.
 */
export async function POST(req: NextRequest) {
  const g = await guardJsonPost(req, { bucket: "portal-verify-send", limit: 10, windowSeconds: 900, maxBytes: 4000 });
  if ("error" in g) return g.error;
  try {
    // A global ceiling too, so a botnet of "different" browsers still can't flood inboxes.
    if (!(await rateLimit("portal-verify-send:all", 600, 900))) return json({ error: "rate_limited" }, 429);

    const captcha = await verifyCaptcha(g.body.captcha, clientIp(req.headers));
    if (captcha === "unavailable") return json({ ok: false, reason: "captcha_unavailable" }, 503);
    if (captcha === "failed") return json({ ok: false, reason: "captcha_failed" }, 400);

    const r = await requestCode(String(g.body.token ?? ""), { fingerprint: g.fingerprint });
    if (!r.ok) {
      if (r.reason === "wait") return json({ ok: false, reason: "wait", retryAfterSeconds: r.retryAfterSeconds }, 429);
      return json({ ok: false, reason: r.reason, ...(r.reason === "state" ? { state: r.state } : {}) }, r.reason === "too_many" ? 429 : 400);
    }
    dispatchOutboxSoon(); // send now rather than waiting for the scheduled run
    return json({ ok: true, challengeId: r.challengeId, sentTo: r.sentTo, expiresInSeconds: r.expiresInSeconds, resendInSeconds: r.resendInSeconds });
  } catch (e) {
    logError("portal.verify.send", e);
    return json({ error: "unavailable" }, 503);
  }
}
