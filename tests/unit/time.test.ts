import { describe, expect, it } from "vitest";
import { addDays, formatTime, isValidDate, localDate, zonedToUtc } from "@/lib/time";

describe("zonedToUtc", () => {
  it("handles Queensland (no daylight saving)", () => {
    expect(zonedToUtc("2026-12-24", "17:00", "Australia/Brisbane").toISOString()).toBe("2026-12-24T07:00:00.000Z");
  });
  it("handles Sydney during daylight saving (AEDT, UTC+11)", () => {
    expect(zonedToUtc("2026-12-24", "17:00", "Australia/Sydney").toISOString()).toBe("2026-12-24T06:00:00.000Z");
  });
  it("handles Sydney outside daylight saving (AEST, UTC+10)", () => {
    expect(zonedToUtc("2026-06-08", "09:00", "Australia/Sydney").toISOString()).toBe("2026-06-07T23:00:00.000Z");
  });
  it("handles Adelaide half-hour offset in summer (UTC+10:30)", () => {
    expect(zonedToUtc("2026-12-24", "17:00", "Australia/Adelaide").toISOString()).toBe("2026-12-24T06:30:00.000Z");
  });
  it("handles Perth (UTC+8, no DST)", () => {
    expect(zonedToUtc("2026-12-24", "17:00", "Australia/Perth").toISOString()).toBe("2026-12-24T09:00:00.000Z");
  });
  it("treats 24:00 as the following midnight", () => {
    expect(zonedToUtc("2026-12-31", "24:00", "Australia/Brisbane").toISOString()).toBe(zonedToUtc("2027-01-01", "00:00", "Australia/Brisbane").toISOString());
  });
  it("is correct across the day the clocks go forward in NSW (4 Oct 2026)", () => {
    const before = zonedToUtc("2026-10-03", "17:00", "Australia/Sydney");
    const after = zonedToUtc("2026-10-05", "08:30", "Australia/Sydney");
    expect(before.toISOString()).toBe("2026-10-03T07:00:00.000Z"); // AEST
    expect(after.toISOString()).toBe("2026-10-04T21:30:00.000Z"); // AEDT
    // 39.5 wall-clock hours, but only 38.5 real hours elapse.
    expect((after.getTime() - before.getTime()) / 3_600_000).toBe(38.5);
  });
  it("spans midnight and calendar years", () => {
    const s = zonedToUtc("2026-12-31", "23:00", "Australia/Melbourne");
    const e = zonedToUtc("2027-01-01", "01:00", "Australia/Melbourne");
    expect(e.getTime() - s.getTime()).toBe(2 * 3_600_000);
    expect(localDate(e, "Australia/Melbourne")).toBe("2027-01-01");
  });
  it("rejects invalid input", () => {
    expect(() => zonedToUtc("2026-02-30", "10:00", "Australia/Brisbane")).toThrow();
    expect(() => zonedToUtc("2026-02-10", "25:00", "Australia/Brisbane")).toThrow();
  });
});

describe("date helpers", () => {
  it("validates real calendar dates only", () => {
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("2027-02-29")).toBe(false);
    expect(isValidDate("2027-13-01")).toBe(false);
  });
  it("adds days across year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });
  it("formats times plainly", () => {
    expect(formatTime("08:30")).toBe("8:30 am");
    expect(formatTime("17:00")).toBe("5 pm");
    expect(formatTime("12:00")).toBe("midday");
    expect(formatTime("00:00")).toBe("12 am");
    expect(formatTime("24:00")).toBe("midnight");
  });
});
