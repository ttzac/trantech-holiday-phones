import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { env } from "@/lib/env";
import { json, logError } from "@/lib/http";
import { verifySvix } from "@/lib/email/webhook";

const STATUS: Record<string, "delivered" | "bounced" | "failed" | null> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "bounced",
  "email.failed": "failed",
};

export async function POST(req: NextRequest) {
  const secret = env().RESEND_WEBHOOK_SECRET;
  if (!secret) return json({ error: "not configured" }, 404);
  const body = await req.text();
  if (body.length > 100_000 || !verifySvix(secret, req.headers, body)) return json({ error: "invalid signature" }, 401);
  try {
    const event = JSON.parse(body) as { type: string; created_at?: string; data?: { email_id?: string } };
    const providerId = event.data?.email_id;
    if (!providerId) return json({ ok: true });
    const db = sql();
    const [row] = await db<{ id: string; invitationId: string | null; kind: string }[]>`
      select id, invitation_id, kind from app.email_outbox where provider_message_id = ${providerId}`;
    if (!row) return json({ ok: true });
    const inserted = await db`
      insert into app.email_events (outbox_id, provider_event_id, event_type, detail)
      values (${row.id}, ${req.headers.get("svix-id")}, ${event.type}, ${db.json({ at: event.created_at ?? null })})
      on conflict (provider_event_id) do nothing returning id`;
    if (!inserted.length) return json({ ok: true, duplicate: true });
    const status = STATUS[event.type];
    if (status) {
      await db`
        update app.email_outbox set status = ${status}::app.email_status,
          delivered_at = case when ${status} = 'delivered' then now() else delivered_at end,
          failed_at = case when ${status} <> 'delivered' then now() else failed_at end
        where id = ${row.id} and status in ('sent', 'delivered')`;
      if (row.invitationId && (row.kind === "invitation" || row.kind === "reminder")) {
        if (status === "delivered") {
          await db`update app.invitations set delivered_at = coalesce(delivered_at, now()) where id = ${row.invitationId}`;
          await db`insert into app.invitation_events (invitation_id, kind) values (${row.invitationId}, 'delivered')`;
        } else {
          await db`update app.invitations set status = 'delivery_failed' where id = ${row.invitationId} and status = 'sent'`;
          await db`insert into app.invitation_events (invitation_id, kind, detail) values (${row.invitationId}, ${status === "bounced" ? "bounced" : "delivery_failed"}, ${db.json({ type: event.type })})`;
        }
      }
    }
    return json({ ok: true });
  } catch (e) {
    logError("webhook.resend", e);
    return json({ error: "failed" }, 500);
  }
}
