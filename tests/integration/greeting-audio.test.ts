import { beforeAll, describe, expect, it } from "vitest";
import { asStaff } from "@/lib/auth/staff";
import { sql, withStaffTx } from "@/lib/db";
import { GREETING_AUDIO_MAX_BYTES } from "@/lib/portal/audio";
import { discardGreetingAudio, readGreetingAudio, resolveSession, saveDraft, storeGreetingAudio, submitRequest } from "@/lib/portal/service";
import { emptyDraft, type Draft } from "@/lib/portal/schema";
import { addParticipants, createCampaign, launchCampaign, revealInvitationLink } from "@/lib/staff/campaigns";
import { admin, CLIENT_A, CLIENT_B, futurePeriod, invitationForClient, meta, startSession, tokenFromLink, viewer } from "../support/fixtures";

const { start, end, year } = futurePeriod();
type Session = NonNullable<Awaited<ReturnType<typeof resolveSession>>>;
let sa: Session;
let sb: Session;

const wav = (extra = 64) => {
  const b = new Uint8Array(12 + extra);
  b.set(Array.from("RIFF\u0000\u0000\u0000\u0000WAVE").map((c) => c.charCodeAt(0)));
  return b;
};
const count = async (requestId: string) => (await sql()<{ n: number }[]>`select count(*)::int n from app.greeting_audio where request_id = ${requestId}`)[0].n;

async function open(clientId: string, campaignId: string): Promise<Session> {
  const token = tokenFromLink(await revealInvitationLink(admin, (await invitationForClient(campaignId, clientId))!));
  const s = await startSession(token, meta);
  if (!s.ok) throw new Error("no session");
  return (await resolveSession(s.sessionToken))!;
}

beforeAll(async () => {
  const campaignId = await createCampaign(admin, {
    name: `Audio ${year}`, kind: "christmas", periodStart: start, periodEnd: end, responseDeadline: `${year}-12-10`, invitationExpiresOn: `${year + 1}-01-15`,
    sendAt: null, reminderIntervalDays: 3, maxReminders: 2, introMessage: "", holidayPhrase: "the break", defaultTemplateId: null, holidayIds: [],
  });
  await addParticipants(admin, campaignId, [CLIENT_A, CLIENT_B]);
  await launchCampaign(admin, campaignId);
  sa = await open(CLIENT_A, campaignId);
  sb = await open(CLIENT_B, campaignId);
});

const draftWith = (audio: unknown): Draft => ({
  ...emptyDraft(),
  operation: "closed",
  periods: [{ id: "p1", kind: "closed", label: "", holidayId: null, startDate: `${year}-12-23`, startTime: "17:00", endDate: `${year + 1}-01-05`, endTime: "08:30", dailyOpen: "", dailyClose: "" }],
  callOption: "greeting_only",
  greetingMode: "audio",
  greetingAudio: audio as Draft["greetingAudio"],
  contactName: "Jordan Lee",
  contactEmail: "jordan@example.test",
  step: 4,
});

describe("audio greetings", () => {
  it("identifies audio from its bytes and refuses anything else", async () => {
    expect(await storeGreetingAudio(sa, { data: new TextEncoder().encode("<script>alert(1)</script>"), durationMs: 1000, source: "uploaded", name: "x.mp3" })).toEqual({ ok: false, reason: "unsupported" });
    expect(await storeGreetingAudio(sa, { data: new Uint8Array(0), durationMs: null, source: "recorded", name: "" })).toEqual({ ok: false, reason: "empty" });
    expect(await storeGreetingAudio(sa, { data: new Uint8Array(GREETING_AUDIO_MAX_BYTES + 1), durationMs: null, source: "uploaded", name: "" })).toEqual({ ok: false, reason: "too_large" });
  });

  it("stores audio without touching the request's status", async () => {
    const q = () => sql()<{ responseStatus: string; draftVersion: number }[]>`select response_status, draft_version from app.requests where participant_id = ${sa.participantId}`;
    const before = (await q())[0];
    const r = await storeGreetingAudio(sa, { data: wav(), durationMs: 5000, source: "recorded", name: "" });
    expect(r.ok).toBe(true);
    expect((await q())[0]).toEqual(before);
    if (r.ok) expect(r.audio.contentType).toBe("audio/wav");
  });

  it("is only readable by the client it belongs to", async () => {
    const r = await storeGreetingAudio(sa, { data: wav(), durationMs: 1000, source: "recorded", name: "" });
    if (!r.ok) throw new Error("store failed");
    expect(await readGreetingAudio(sa, r.audio.id)).not.toBeNull();
    expect(await readGreetingAudio(sb, r.audio.id)).toBeNull();
    await discardGreetingAudio(sb, r.audio.id);
    expect(await readGreetingAudio(sa, r.audio.id)).not.toBeNull(); // another client's discard did nothing
  });

  it("keeps only the latest unsubmitted take", async () => {
    const [{ id: requestId }] = await sql()<{ id: string }[]>`select id from app.requests where participant_id = ${sa.participantId}`;
    await storeGreetingAudio(sa, { data: wav(), durationMs: 1, source: "recorded", name: "" });
    const last = await storeGreetingAudio(sa, { data: wav(100), durationMs: 2, source: "recorded", name: "" });
    expect(await count(requestId)).toBe(1);
    expect(last.ok && (await readGreetingAudio(sa, last.audio.id))?.data.length).toBe(112);
  });

  it("submits an audio greeting, rejects someone else's recording, and keeps submitted audio", async () => {
    const mine = await storeGreetingAudio(sa, { data: wav(), durationMs: 3000, source: "recorded", name: "" });
    const theirs = await storeGreetingAudio(sb, { data: wav(), durationMs: 3000, source: "recorded", name: "" });
    if (!mine.ok || !theirs.ok) throw new Error("store failed");

    const stolen = await submitRequest(sa, draftWith(theirs.audio), crypto.randomUUID(), meta);
    expect(stolen.ok).toBe(false);
    expect(!stolen.ok && stolen.reason === "invalid" && stolen.issues.map((i) => i.path)).toEqual(["greetingAudio"]);

    expect((await submitRequest(sa, draftWith(null), crypto.randomUUID(), meta)).ok).toBe(false);

    const ok = await submitRequest(sa, draftWith(mine.audio), crypto.randomUUID(), meta);
    expect(ok.ok).toBe(true);
    const [rev] = await sql()<{ greetingText: string }[]>`select greeting_text from app.request_revisions r join app.requests q on q.id = r.request_id where q.participant_id = ${sa.participantId}`;
    expect(rev.greetingText).toBe("");

    // A later replacement take and discard never remove the recording a submitted revision uses.
    await storeGreetingAudio(sa, { data: wav(), durationMs: 1, source: "recorded", name: "" });
    await discardGreetingAudio(sa, mine.audio.id);
    expect(await readGreetingAudio(sa, mine.audio.id)).not.toBeNull();
  });

  it("is readable by staff under RLS, never writable, and hidden without MFA", async () => {
    const [row] = await sql()<{ id: string }[]>`select a.id from app.greeting_audio a join app.requests q on q.id = a.request_id where q.participant_id = ${sa.participantId} limit 1`;
    expect((await asStaff(admin, (tx) => tx`select id from app.greeting_audio where id = ${row.id}`)).length).toBe(1);
    expect((await asStaff(viewer, (tx) => tx`select id from app.greeting_audio where id = ${row.id}`)).length).toBe(1);
    await expect(withStaffTx(admin.claims, (tx) => tx`delete from app.greeting_audio where id = ${row.id}`)).rejects.toThrow();
    const noMfa = await withStaffTx({ ...admin.claims, aal: "aal1" as never }, (tx) => tx`select id from app.greeting_audio`);
    expect(noMfa.length).toBe(0);
  });

  it("autosaves a draft that has no recording yet", async () => {
    const [{ draftVersion }] = await sql()<{ draftVersion: number }[]>`select draft_version from app.requests where participant_id = ${sb.participantId}`;
    expect((await saveDraft(sb, draftWith(null), draftVersion, meta)).ok).toBe(true);
  });
});
