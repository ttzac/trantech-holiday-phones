import type { NextRequest } from "next/server";
import { asStaff, audit, getStaffState } from "@/lib/auth/staff";
import { audioResponse, json } from "@/lib/http";
import { audioExtension } from "@/lib/portal/audio";

/** Staff-only, audited playback/download of a client's recorded or uploaded greeting. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const state = await getStaffState();
  if (state.status !== "ok") return json({ error: "unauthorised" }, 401);
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return json({ error: "not_found" }, 404);
  const download = req.nextUrl.searchParams.get("download") === "1";
  const range = req.headers.get("range");

  const row = await asStaff(state.staff, async (tx) => {
    const [a] = await tx<{ contentType: string; data: Buffer; requestId: string; clientId: string; reference: string; businessName: string }[]>`
      select a.content_type, a.data, a.request_id, a.client_id, r.reference, cl.business_name
        from app.greeting_audio a
        join app.requests r on r.id = a.request_id
        join app.clients cl on cl.id = a.client_id
       where a.id = ${id}`;
    // Players issue several range requests per listen; record one audit entry per listen or download.
    if (a && (download || !range || /^bytes=0-/.test(range))) {
      await audit(tx, download ? "greeting_audio.download" : "greeting_audio.play", { type: "request", id: a.requestId, clientId: a.clientId }, `${download ? "Downloaded" : "Played"} audio greeting for ${a.businessName} (${a.reference})`);
    }
    return a;
  });
  if (!row) return json({ error: "not_found" }, 404);
  const name = `greeting-${row.reference}.${audioExtension(row.contentType)}`;
  return audioResponse(row.data, row.contentType, range, `${download ? "attachment" : "inline"}; filename="${name}"`);
}
