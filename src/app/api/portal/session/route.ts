import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { json, PORTAL_SESSION_COOKIE } from "@/lib/http";
import { endSession } from "@/lib/portal/service";

/*
 * There is deliberately no POST here: a portal session is only ever created by a correct emailed
 * code (/api/portal/verify/confirm).
 */

/** Signs the client out of this device. */
export async function DELETE(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return json({ error: "forbidden" }, 403);
  const store = await cookies();
  await endSession(store.get(PORTAL_SESSION_COOKIE)?.value);
  store.delete(PORTAL_SESSION_COOKIE);
  return json({ ok: true });
}
