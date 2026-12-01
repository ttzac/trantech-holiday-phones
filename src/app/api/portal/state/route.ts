import { cookies } from "next/headers";
import { json } from "@/lib/http";
import { PORTAL_SESSION_COOKIE } from "@/lib/http";
import { resolveSession } from "@/lib/portal/service";

/** Whether this browser holds a live portal session. Reveals nothing else. */
export async function GET() {
  const session = await resolveSession((await cookies()).get(PORTAL_SESSION_COOKIE)?.value);
  return json({ ok: Boolean(session) }, session ? 200 : 401);
}
