import { describe, expect, it } from "vitest";
import { arrangementStatuses, buildMonthEvents, compactHours, holidayFor, holidayMarkers, monthLabel, monthOf, monthWeeks, orderRange, rangeLabel, shiftMonth } from "@/lib/portal/calendar-model";
import type { HolidayOption } from "@/lib/portal/presets";
import type { Period } from "@/lib/portal/schema";

const tz = "Australia/Brisbane";
const closed = (id: string, startDate: string, startTime: string, endDate: string, endTime: string, label = ""): Period => ({ id, kind: "closed", label, holidayId: null, startDate, startTime, endDate, endTime, dailyOpen: "", dailyClose: "" });
const reduced = (id: string, startDate: string, endDate: string): Period => ({ id, kind: "reduced_hours", label: "", holidayId: null, startDate, startTime: "", endDate, endTime: "", dailyOpen: "09:00", dailyClose: "15:00" });
const xmas: HolidayOption = { id: "h-xmas", name: "Christmas Day", holidayDate: "2026-12-25", regionalNote: null, partDayStart: null, isSubstitute: false };
const noStatus = {};

describe("month grid", () => {
  it("is Monday-first and includes neighbouring days", () => {
    const weeks = monthWeeks("2026-12-01"); // 1 Dec 2026 is a Tuesday
    expect(weeks[0][0]).toBe("2026-11-30");
    expect(weeks[0][1]).toBe("2026-12-01");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.at(-1)!.includes("2026-12-31")).toBe(true);
    expect(weeks.at(-1)![6]).toBe("2027-01-03");
  });
  it("sizes the grid to the month", () => {
    expect(monthWeeks("2027-02-01")).toHaveLength(4); // starts on a Monday, 28 days
    expect(monthWeeks("2026-02-01")).toHaveLength(5);
    expect(monthWeeks("2026-08-01")).toHaveLength(6); // starts on a Saturday, 31 days
  });
  it("shifts across year boundaries", () => {
    expect(shiftMonth("2026-12-01", 1)).toBe("2027-01-01");
    expect(shiftMonth("2027-01-01", -1)).toBe("2026-12-01");
    expect(shiftMonth("2026-01-01", -1)).toBe("2025-12-01");
    expect(shiftMonth("2026-11-01", 14)).toBe("2028-01-01");
  });
  it("labels, normalises and orders", () => {
    expect(monthLabel("2026-12-01")).toBe("December 2026");
    expect(monthOf("2027-01-17")).toBe("2027-01-01");
    expect(orderRange("2026-12-28", "2026-12-24")).toEqual({ start: "2026-12-24", end: "2026-12-28" });
    expect(orderRange("2026-12-24", "2026-12-24")).toEqual({ start: "2026-12-24", end: "2026-12-24" });
    expect(rangeLabel("2026-12-24", "2026-12-28")).toBe("24 to 28 December");
    expect(rangeLabel("2026-12-30", "2027-01-02")).toBe("30 December to 2 January");
    expect(rangeLabel("2026-12-25", "2026-12-25")).toBe("25 December");
  });
});

describe("buildMonthEvents", () => {
  const weeks = monthWeeks("2026-12-01");
  const run = (periods: Period[], statuses = noStatus) => buildMonthEvents({ weeks, periods, holidays: [], timezone: tz, statuses });

  it("draws one continuous bar per week and keeps it continuing across rows", () => {
    // Closes Thu 24 Dec at 17:00, reopens Tue 5 Jan 08:30. Weeks: 21-27 Dec, 28 Dec-3 Jan, 4-10 Jan (not in Dec grid).
    const ev = run([closed("a", "2026-12-24", "17:00", "2027-01-05", "08:30", "Christmas shutdown")]);
    const w3 = ev[3]; // 21–27 Dec
    expect(w3).toHaveLength(1);
    expect(w3[0]).toMatchObject({ startCol: 3, endCol: 6, continuesBefore: false, continuesAfter: true, label: "Christmas shutdown", kind: "closed" });
    const w4 = ev[4]; // 28 Dec – 3 Jan
    expect(w4).toHaveLength(1);
    expect(w4[0]).toMatchObject({ startCol: 0, endCol: 6, continuesBefore: true, continuesAfter: true });
    expect(ev.flat().filter((e) => e.weekIndex < 3)).toHaveLength(0);
    expect(w3[0].firstDate).toBe("2026-12-24");
    expect(w3[0].lastDate).toBe("2027-01-05");
  });

  it("counts the days a closure only partly covers", () => {
    // Reopens at 10:00 on the 30th: the 30th still shows.
    const ev = run([closed("a", "2026-12-29", "00:00", "2026-12-30", "10:00")]).flat();
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ firstDate: "2026-12-29", lastDate: "2026-12-30" });
    // Ends exactly at midnight: the next day is not included.
    const ev2 = run([closed("b", "2026-12-24", "00:00", "2026-12-26", "00:00")]).flat();
    expect(ev2[0].lastDate).toBe("2026-12-25");
  });

  it("packs overlapping arrangements into separate lanes and reuses free lanes", () => {
    const a = closed("a", "2026-12-22", "00:00", "2026-12-29", "00:00");
    const b = reduced("b", "2026-12-24", "2026-12-26");
    const c = closed("c", "2026-12-28", "00:00", "2026-12-29", "00:00"); // after b ends, in the same week row as the tail of a
    const week = run([a, b, c])[3];
    const lane = (id: string) => week.find((e) => e.periodId === id)?.lane;
    expect(lane("a")).toBe(0);
    expect(lane("b")).toBe(1);
    const next = run([a, b, c])[4];
    expect(next.map((e) => e.periodId).sort()).toEqual(["a", "c"].sort());
    expect(next.find((e) => e.periodId === "a")!.lane).not.toBe(next.find((e) => e.periodId === "c")!.lane);
  });

  it("labels reduced hours and skips incomplete periods", () => {
    const ev = run([reduced("r", "2026-12-23", "2026-12-23"), closed("x", "", "", "", "")]).flat();
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: "reduced", label: "9–3", fullLabel: "Open 9am–3pm" });
    expect(compactHours("08:30", "15:00")).toBe("8:30–3");
    expect(compactHours("09:00", "11:00")).toBe("9–11am");
    expect(compactHours("18:00", "02:00")).toBe("6pm–2am");
  });

  it("carries real status, defaulting to draft", () => {
    const ev = run([closed("a", "2026-12-24", "00:00", "2026-12-26", "00:00")], { a: "confirmed" }).flat();
    expect(ev[0].status).toBe("confirmed");
    expect(run([closed("a", "2026-12-24", "00:00", "2026-12-26", "00:00")]).flat()[0].status).toBe("draft");
  });

  it("splits a bar at the Dec to Jan month boundary grid", () => {
    const jan = buildMonthEvents({ weeks: monthWeeks("2027-01-01"), periods: [closed("a", "2026-12-20", "00:00", "2027-01-03", "00:00")], holidays: [], timezone: tz, statuses: noStatus });
    // The January grid's first row is 28 Dec – 3 Jan; the bar began before it and ends on Sunday 2 Jan.
    expect(jan[0][0]).toMatchObject({ startCol: 0, endCol: 5, continuesBefore: true, continuesAfter: false });
    expect(jan[0][0].lastDate).toBe("2027-01-02");
  });
});

describe("holidays", () => {
  it("is a marker only until the client arranges it", () => {
    const markers = holidayMarkers([xmas], [], tz);
    expect(holidayFor("2026-12-25", markers)).toMatchObject({ arranged: false });
    expect(holidayFor("2026-12-26", markers)).toBeNull();
    // No arrangement means no bar either.
    expect(buildMonthEvents({ weeks: monthWeeks("2026-12-01"), periods: [], holidays: [xmas], timezone: tz, statuses: {} }).flat()).toHaveLength(0);
  });
  it("knows when a closure already covers the holiday", () => {
    const markers = holidayMarkers([xmas], [closed("a", "2026-12-24", "00:00", "2026-12-28", "00:00")], tz);
    expect(holidayFor("2026-12-25", markers)).toMatchObject({ arranged: true });
  });
});

describe("arrangementStatuses", () => {
  const a = closed("a", "2026-12-24", "00:00", "2026-12-28", "00:00", "Shutdown");
  it("is draft when nothing was submitted", () => {
    expect(arrangementStatuses([a], null, "not_started", "in_progress")).toEqual({ a: "draft" });
  });
  it("is requested once submitted, ignoring label edits", () => {
    expect(arrangementStatuses([{ ...a, label: "Renamed" }], [a], "awaiting_review", "submitted")).toEqual({ a: "requested" });
  });
  it("is draft again when dates changed after submission or it is new", () => {
    const moved = { ...a, endDate: "2026-12-29" };
    const fresh = closed("b", "2027-01-02", "00:00", "2027-01-03", "00:00");
    expect(arrangementStatuses([moved, fresh], [a], "awaiting_review", "amended")).toEqual({ a: "draft", b: "draft" });
  });
  it("is confirmed only when verified or completed", () => {
    expect(arrangementStatuses([a], [a], "configured", "submitted")).toEqual({ a: "requested" });
    expect(arrangementStatuses([a], [a], "verified", "submitted")).toEqual({ a: "confirmed" });
    expect(arrangementStatuses([a], [a], "completed", "submitted")).toEqual({ a: "confirmed" });
  });
  it("treats a withdrawn request as nothing outstanding", () => {
    expect(arrangementStatuses([a], [a], "verified", "withdrawn")).toEqual({ a: "draft" });
  });
});
