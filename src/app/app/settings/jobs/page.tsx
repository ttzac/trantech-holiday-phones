import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { ActionForm } from "@/components/staff/action-form";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { asStaff, assertStaff, audit, requireStaff } from "@/lib/auth/staff";
import { runTick } from "@/lib/jobs/tick";
import { formatInstant } from "@/lib/time";

export const metadata: Metadata = { title: "Scheduled jobs" };

async function runNow(): Promise<{ ok?: boolean; error?: string; message?: string }> {
  "use server";
  const staff = await assertStaff("admin");
  await asStaff(staff, (tx) => audit(tx, "settings.job_run", { type: "job" }, "Ran scheduled jobs manually"));
  const r = await runTick("manual");
  revalidatePath("/app/settings/jobs");
  if (r.skipped) return { error: "A run is already in progress. Try again in a few minutes." };
  return r.errors.length ? { error: `Finished with errors: ${r.errors.join("; ")}` } : { ok: true, message: "Run complete." };
}

export default async function JobsPage() {
  const staff = await requireStaff("admin");
  const runs = await asStaff(staff, (tx) => tx<{ id: number; trigger: string; startedAt: Date; finishedAt: Date | null; status: string; stats: Record<string, unknown>; error: string | null }[]>`
    select id, trigger, started_at, finished_at, status, stats, error from app.job_runs order by started_at desc limit 50`);
  const [{ stale }] = await asStaff(staff, (tx) => tx<{ stale: boolean }[]>`
    select not exists (select 1 from app.job_runs where trigger = 'schedule' and started_at > now() - interval '26 hours') as stale`);
  return (
    <Panel
      flush
      title="Scheduled jobs"
      description="Sends scheduled invitations and reminders, expires old links, reminds technicians and sends the daily summary."
      actions={
        <ActionForm action={runNow}>
          <SubmitButton variant="secondary" size="xs" pendingLabel="Running…">
            Run now
          </SubmitButton>
        </ActionForm>
      }
    >
      {stale && (
        <div className="p-3">
          <Alert tone="warning" size="sm" title="No scheduled run in the last day. Check the Vercel cron configuration and CRON_SECRET (docs/deployment.md)." />
        </div>
      )}
      {runs.length === 0 ? (
        <EmptyState title="No runs yet" description="Runs appear here after the next scheduled run, or when you use Run now." />
      ) : (
        <ul className="divide-y divide-line-subtle">
          {runs.map((r) => (
            <li key={r.id} className="px-5 py-3 text-base">
              <div className="flex flex-wrap items-center gap-3">
                <span className="tabular text-fg-secondary">{formatInstant(r.startedAt, "Australia/Brisbane")}</span>
                <StatusBadge tone={r.status === "succeeded" ? "success" : r.status === "failed" ? "danger" : r.status === "running" ? "info" : "neutral"}>{r.status}</StatusBadge>
                <span className="text-fg-muted">{r.trigger}</span>
              </div>
              {Object.keys(r.stats).length > 0 && <p className="mt-1 font-mono text-sm text-fg-muted">{JSON.stringify(r.stats)}</p>}
              {r.error && <p className="mt-1 text-sm text-error-text">{r.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
