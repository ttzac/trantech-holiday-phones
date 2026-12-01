import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { Empty, Notice, Panel, Status } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { asStaff, assertStaff, audit, requireStaff } from "@/lib/auth/staff";
import { dispatchOutboxSoon } from "@/lib/email/dispatch";
import { emailConfigured, env } from "@/lib/env";
import { EMAIL_STATUS } from "@/lib/labels";
import { formatInstant } from "@/lib/time";

export const metadata: Metadata = { title: "Email" };

async function retryAction(form: FormData) {
  "use server";
  const staff = await assertStaff("admin");
  const id = String(form.get("id"));
  await asStaff(staff, async (tx) => {
    await tx`update app.email_outbox set status = 'queued', next_attempt_at = now(), last_error = null where id = ${id} and status in ('failed', 'not_configured')`;
    await audit(tx, "email.retried", { type: "email", id }, "Retried an email");
  });
  dispatchOutboxSoon();
  revalidatePath("/app/settings/email");
}

export default async function EmailPage() {
  const staff = await requireStaff("admin");
  const [outbox, [counts]] = await asStaff(staff, async (tx) => [
    await tx<{ id: string; kind: string; toEmail: string; subject: string; status: string; attempts: number; lastError: string | null; createdAt: Date; sentAt: Date | null }[]>`
      select id, kind, to_email, subject, status, attempts, last_error, created_at, sent_at from app.email_outbox order by created_at desc limit 100`,
    await tx<{ queued: number; failed: number; notConfigured: number; delivered: number }[]>`
      select count(*) filter (where status in ('queued', 'sending'))::int as queued, count(*) filter (where status in ('failed', 'bounced'))::int as failed,
             count(*) filter (where status = 'not_configured')::int as not_configured, count(*) filter (where status = 'delivered')::int as delivered from app.email_outbox`,
  ]);
  const configured = emailConfigured();
  const domain = "trantech.com.au";
  return (
    <div className="space-y-6">
      {configured ? (
        <Notice tone="success" title="Email is configured">
          Sending through Resend.{env().RESEND_WEBHOOK_SECRET ? " Delivery webhooks are verified, so “Delivered” means the provider confirmed it." : " Add RESEND_WEBHOOK_SECRET to record deliveries and bounces."}
        </Notice>
      ) : (
        <Notice tone="warning" title="Email is not configured — nothing is being sent">
          Emails are recorded below as “Not sent”. Share client links with “Copy link” on each campaign until RESEND_API_KEY is set. Then use Retry to send anything still relevant.
        </Notice>
      )}
      <Panel title="Sending domain setup" description={`Add these in DNS for ${domain}, using the exact values shown in Resend → Domains.`}>
        <ul className="space-y-2 text-[13px] text-ink-2">
          <li>
            <strong className="text-ink">SPF</strong> — TXT record on the sending subdomain including Resend&apos;s <code className="font-mono">include:</code> value.
          </li>
          <li>
            <strong className="text-ink">DKIM</strong> — the TXT record (resend._domainkey) Resend generates for your domain.
          </li>
          <li>
            <strong className="text-ink">DMARC</strong> — TXT on _dmarc.{domain}, e.g. <code className="font-mono">v=DMARC1; p=quarantine; rua=mailto:dmarc@{domain}</code>. Start with p=none if DMARC isn&apos;t set up yet.
          </li>
          <li>
            <strong className="text-ink">Webhook</strong> — in Resend, point events to <code className="font-mono">{env().APP_BASE_URL}/api/webhooks/resend</code> and copy its signing secret to RESEND_WEBHOOK_SECRET.
          </li>
        </ul>
      </Panel>
      <Panel title="Recent emails" description={`${counts.queued} queued · ${counts.delivered} delivered · ${counts.failed} failed · ${counts.notConfigured} not sent`} flush>
        {outbox.length === 0 ? (
          <Empty title="No emails yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[12px] text-muted">
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">To</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">When</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {outbox.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2">
                      <div className="text-ink">{o.subject}</div>
                      <div className="text-[12px] text-muted">{o.kind.replace(/_/g, " ")}</div>
                    </td>
                    <td className="px-4 py-2 text-ink-2">{o.toEmail}</td>
                    <td className="px-4 py-2">
                      <Status tone={EMAIL_STATUS[o.status].tone}>{EMAIL_STATUS[o.status].label}</Status>
                      {o.lastError && o.status !== "not_configured" && <div className="text-[12px] text-danger">{o.lastError}</div>}
                    </td>
                    <td className="tabular px-4 py-2 text-ink-2">{formatInstant(o.sentAt ?? o.createdAt, "Australia/Brisbane")}</td>
                    <td className="px-4 py-2 text-right">
                      {configured && (o.status === "failed" || o.status === "not_configured") && (
                        <form action={retryAction}>
                          <input type="hidden" name="id" value={o.id} />
                          <SubmitButton variant="ghost" size="sm" pendingLabel="…">
                            Retry
                          </SubmitButton>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
