import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { json, logError } from "@/lib/http";
import { runTick } from "@/lib/jobs/tick";

export const maxDuration = 300;

function authorised(req: NextRequest) {
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env().CRON_SECRET}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by Vercel on a schedule with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(req: NextRequest) {
  if (!authorised(req)) return json({ error: "unauthorised" }, 401);
  try {
    return json(await runTick("schedule"));
  } catch (e) {
    logError("jobs.tick", e);
    return json({ error: "failed" }, 500);
  }
}
