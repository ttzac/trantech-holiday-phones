import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { ActionForm } from "@/components/staff/action-form";
import { Empty, Panel, Status } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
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
          <SubmitButton variant="secondary" size="sm" pendingLabel="Running…">
            Run now
          </SubmitButton>
        </ActionForm>
      }
    >
      {stale && (
        <p className="border-b border-line bg-warning-soft px-5 py-3 text-[13px] text-warning">
          No scheduled run in the last day. Check the Vercel cron configuration and CRON_SECRET (docs/deployment.md).
        </p>
      )}
      {runs.length === 0 ? (
        <Empty title="No runs yet" />
      ) : (
        <ul className="divide-y divide-line">
          {runs.map((r) => (
            <li key={r.id} className="px-5 py-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="tabular text-ink-2">{formatInstant(r.startedAt, "Australia/Brisbane")}</span>
                <Status tone={r.status === "succeeded" ? "success" : r.status === "failed" ? "danger" : r.status === "running" ? "info" : "neutral"}>{r.status}</Status>
                <span className="text-muted">{r.trigger}</span>
              </div>
              {Object.keys(r.stats).length > 0 && <p className="mt-1 font-mono text-[11px] text-muted">{JSON.stringify(r.stats)}</p>}
              {r.error && <p className="mt-1 text-[12px] text-danger">{r.error}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
