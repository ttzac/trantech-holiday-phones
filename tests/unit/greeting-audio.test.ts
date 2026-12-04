import { describe, expect, it } from "vitest";
import { GREETING_AUDIO_MAX_BYTES, formatDuration, sniffAudio } from "@/lib/portal/audio";
import { draftSchema, emptyDraft, isMaterialChange, validateForSubmit, type Draft } from "@/lib/portal/schema";

const ctx = { timezone: "Australia/Brisbane", campaignStart: "2030-12-24", campaignEnd: "2031-01-02", today: "2030-12-01", allowedLocationIds: [], allowedPhoneSystemIds: [] };
const period = { id: "a", kind: "closed" as const, label: "", holidayId: null, startDate: "2030-12-24", startTime: "17:00", endDate: "2031-01-02", endTime: "08:30", dailyOpen: "", dailyClose: "" };
const base = (patch: Partial<Draft>): Draft => ({ ...emptyDraft(), contactName: "Jo Citizen", contactEmail: "jo@example.com", operation: "closed", callOption: "greeting_only", periods: [period], ...patch });
const audio = { id: "22222222-2222-4222-8222-222222222222", durationMs: 12_000, bytes: 4000, contentType: "audio/webm" as const, source: "recorded" as const, name: "" };

const bytes = (...b: (number | string)[]) => new Uint8Array(b.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));
const pad = (u: Uint8Array) => {
  const o = new Uint8Array(Math.max(16, u.length));
  o.set(u);
  return o;
};

describe("audio greeting validation", () => {
  it("accepts a saved audio greeting instead of text", () => {
    expect(validateForSubmit(base({ greetingMode: "audio", greetingAudio: audio }), ctx).issues).toEqual([]);
  });
  it("needs the audio when audio mode is chosen, and ignores stray text", () => {
    const issues = validateForSubmit(base({ greetingMode: "audio", greetingAudio: null, greetingText: "A long enough written greeting." }), ctx).issues;
    expect(issues.map((i) => i.path)).toEqual(["greetingAudio"]);
    expect(issues[0].step).toBe(3);
  });
  it("still requires text in the written modes", () => {
    expect(validateForSubmit(base({ greetingMode: "custom", greetingAudio: audio }), ctx).issues.map((i) => i.path)).toContain("greetingText");
  });
  it("keeps older payloads (no audio fields) parseable", () => {
    const old = JSON.parse(JSON.stringify(emptyDraft()));
    delete old.greetingAudio;
    const parsed = draftSchema.parse(old);
    expect(parsed.greetingAudio).toBeNull();
    expect(parsed.greetingMode).toBe("template");
  });
  it("rejects malformed audio references", () => {
    expect(draftSchema.safeParse({ greetingMode: "audio", greetingAudio: { ...audio, id: "nope" } }).success).toBe(false);
    expect(draftSchema.safeParse({ greetingAudio: { ...audio, contentType: "text/html" } }).success).toBe(false);
    expect(draftSchema.safeParse({ greetingAudio: { ...audio, bytes: GREETING_AUDIO_MAX_BYTES + 1 } }).success).toBe(false);
  });
  it("treats a replaced recording as a material change", () => {
    const a = base({ greetingMode: "audio", greetingAudio: audio });
    expect(isMaterialChange(a, { ...a, greetingAudio: { ...audio, id: "33333333-3333-4333-8333-333333333333" } })).toBe(true);
    expect(isMaterialChange(a, { ...a })).toBe(false);
  });
});

describe("sniffAudio", () => {
  it("identifies common audio containers from their bytes", () => {
    expect(sniffAudio(pad(bytes("RIFF", 0, 0, 0, 0, "WAVE")))).toBe("audio/wav");
    expect(sniffAudio(pad(bytes("OggS")))).toBe("audio/ogg");
    expect(sniffAudio(pad(bytes(0x1a, 0x45, 0xdf, 0xa3)))).toBe("audio/webm");
    expect(sniffAudio(pad(bytes(0, 0, 0, 0x20, "ftypM4A ")))).toBe("audio/mp4");
    expect(sniffAudio(pad(bytes("ID3", 3, 0)))).toBe("audio/mpeg");
    expect(sniffAudio(pad(bytes(0xff, 0xfb, 0x90, 0x00)))).toBe("audio/mpeg");
  });
  it("rejects everything else, whatever the name or declared type", () => {
    expect(sniffAudio(pad(bytes("<html><script>alert(1)</script>")))).toBeNull();
    expect(sniffAudio(pad(bytes("MZ")))).toBeNull();
    expect(sniffAudio(pad(bytes("%PDF-1.7")))).toBeNull();
    expect(sniffAudio(new Uint8Array(4))).toBeNull();
  });
});

describe("formatDuration", () => {
  it("formats m:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65_400)).toBe("1:05");
    expect(formatDuration(120_000)).toBe("2:00");
  });
});
