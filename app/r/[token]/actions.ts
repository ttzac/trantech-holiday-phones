"use server";
import { headers } from "next/headers";
import { addRequest, getClientByToken, type Payload, type Period } from "@/lib/store";

const hits = new Map<string, number[]>();
function limited(key: string) {
  const now = Date.now(); const a = (hits.get(key) || []).filter((t) => now - t < 600_000);
  a.push(now); hits.set(key, a); return a.length > 8;
}
const s = (v: FormDataEntryValue | null, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);
const dateOk = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export type State = { ok?: boolean; error?: string };
export async function submit(token: string, _prev: State, fd: FormData): Promise<State> {
  if (s(fd.get("website"), 50)) return { ok: true }; // honeypot
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0] || "unknown";
  if (limited(ip) || limited(token)) return { error: "Too many submissions. Please wait a few minutes." };
  const client = await getClientByToken(token);
  if (!client) return { error: "This link is no longer valid. Please contact TranTech." };

  const periods: Period[] = [];
  for (let i = 0; i < 6; i++) {
    const type = s(fd.get(`p${i}type`), 10), from = s(fd.get(`p${i}from`), 10), to = s(fd.get(`p${i}to`), 10);
    if (!from && !to) continue;
    if (!dateOk(from) || !dateOk(to) || to < from) return { error: `Period ${i + 1}: please check the dates.` };
    periods.push({ type: type === "reduced" ? "reduced" : "closed", from, to, hours: s(fd.get(`p${i}hours`), 80) || undefined });
  }
  if (!periods.length) return { error: "Please add at least one closure or reduced-hours period." };
  const afterHours = (["voicemail", "divert", "message-only"].includes(s(fd.get("afterHours"), 20)) ? s(fd.get("afterHours"), 20) : "voicemail") as Payload["afterHours"];
  const divertNumber = s(fd.get("divertNumber"), 20);
  if (afterHours === "divert" && !/^[0-9+() \-]{8,20}$/.test(divertNumber)) return { error: "Please enter a valid divert number." };
  const payload: Payload = {
    contactName: s(fd.get("contactName"), 80), contactPhone: s(fd.get("contactPhone"), 30), numbers: s(fd.get("numbers"), 300),
    periods, greeting: s(fd.get("greeting"), 800), useStandard: fd.get("useStandard") === "on",
    afterHours, divertNumber: afterHours === "divert" ? divertNumber : undefined, notes: s(fd.get("notes"), 800) || undefined,
  };
  if (!payload.contactName || !payload.contactPhone) return { error: "Please enter your name and phone number." };
  if (!payload.useStandard && !payload.greeting) return { error: "Please enter your greeting wording or tick the standard message." };
  await addRequest(client.id, payload, ip);
  return { ok: true };
}
