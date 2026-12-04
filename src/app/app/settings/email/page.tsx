import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { TableContainer } from "@/components/ui/table";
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
  const th = "h-10 px-3 text-left text-sm font-normal text-fg-muted first:rounded-l-[10px] last:rounded-r-[10px]";
  const domain = "trantech.com.au";
  return (
    <div className="flex flex-col gap-group">
      {configured ? (
        <Alert tone="success" title="Email is configured">
          Sending through Resend.{env().RESEND_WEBHOOK_SECRET ? " Delivery webhooks are verified, so “Delivered” means the provider confirmed it." : " Add RESEND_WEBHOOK_SECRET to record deliveries and bounces."}
        </Alert>
      ) : (
        <Alert tone="warning" title="Email is not configured — nothing is being sent">
          Emails are recorded below as “Not sent”. Share client links with “Copy link” on each campaign until RESEND_API_KEY is set. Then use Retry to send anything still relevant.
        </Alert>
      )}
      <Panel title="Sending domain setup" description={`Add these in DNS for ${domain}, using the exact values shown in Resend → Domains.`}>
        <ul className="flex flex-col gap-item text-base text-fg-secondary">
          <li>
            <strong className="font-medium text-fg">SPF</strong> — TXT record on the sending subdomain including Resend&apos;s <code className="font-mono">include:</code> value.
          </li>
          <li>
            <strong className="font-medium text-fg">DKIM</strong> — the TXT record (resend._domainkey) Resend generates for your domain.
          </li>
          <li>
            <strong className="font-medium text-fg">DMARC</strong> — TXT on _dmarc.{domain}, e.g. <code className="font-mono">v=DMARC1; p=quarantine; rua=mailto:dmarc@{domain}</code>. Start with p=none if DMARC isn&apos;t set up yet.
          </li>
          <li>
            <strong className="font-medium text-fg">Webhook</strong> — in Resend, point events to <code className="font-mono">{env().APP_BASE_URL}/api/webhooks/resend</code> and copy its signing secret to RESEND_WEBHOOK_SECRET.
          </li>
        </ul>
      </Panel>
      <Panel title="Recent emails" description={`${counts.queued} queued · ${counts.delivered} delivered · ${counts.failed} failed · ${counts.notConfigured} not sent`} flush>
        {outbox.length === 0 ? (
          <EmptyState title="No emails yet" description="Emails the app sends or queues will appear here." />
        ) : (
          <TableContainer>
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-base">
              <thead className="bg-subtle">
                <tr>
                  <th className={th}>Email</th>
                  <th className={th}>To</th>
                  <th className={th}>Status</th>
                  <th className={th}>When</th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {outbox.map((o) => (
                  <tr key={o.id} className="hover:bg-subtle [&:last-child>td]:border-0 [&>td]:border-b [&>td]:border-line-subtle">
                    <td className="px-3 py-3 align-top">
                      <div className="text-fg">{o.subject}</div>
                      <div className="text-sm text-fg-muted">{o.kind.replace(/_/g, " ")}</div>
                    </td>
                    <td className="px-3 py-3 align-top text-fg-secondary">{o.toEmail}</td>
                    <td className="px-3 py-3 align-top">
                      <StatusBadge tone={EMAIL_STATUS[o.status].tone}>{EMAIL_STATUS[o.status].label}</StatusBadge>
                      {o.lastError && o.status !== "not_configured" && <div className="mt-1 text-sm text-error-text">{o.lastError}</div>}
                    </td>
                    <td className="tabular px-3 py-3 align-top text-fg-secondary">{formatInstant(o.sentAt ?? o.createdAt, "Australia/Brisbane")}</td>
                    <td className="px-3 py-3 text-right align-top">
                      {configured && (o.status === "failed" || o.status === "not_configured") && (
                        <form action={retryAction}>
                          <input type="hidden" name="id" value={o.id} />
                          <SubmitButton variant="ghost" size="2xs" pendingLabel="…">
                            Retry
                          </SubmitButton>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableContainer>
        )}
      </Panel>
    </div>
  );
}
