import { describe, expect, it } from "vitest";
import { buildEntries, buildWeekBars, groupClosureRanges, overflowByColumn, rangeSummary, deadlineState, entriesByDate, groupDay, gridRange, implementationDeadline, monthEnd, monthGrid, nextOwnClosure, parseMonth, periodsFromPayload, shiftMonth } from "@/lib/staff/calendar";

const closed = (id: string, startDate: string, endDate: string) => ({ id, kind: "closed", startDate, startTime: "00:00", endDate, endTime: "00:00" });

describe("month helpers", () => {
  it("parses and falls back", () => {
    expect(parseMonth("2026-12", "2026-01-05")).toBe("2026-12");
    expect(parseMonth("2026-13", "2026-01-05")).toBe("2026-01");
    expect(parseMonth(undefined, "2026-01-05")).toBe("2026-01");
  });
  it("shifts across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("builds Monday-first full weeks", () => {
    const weeks = monthGrid("2026-12");
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0][0].date).toBe("2026-11-30");
    expect(weeks.at(-1)![6].date).toBe("2027-01-03");
    expect(monthEnd("2026-02")).toBe("2026-02-28");
    expect(gridRange("2026-12")).toEqual({ from: "2026-11-30", to: "2027-01-03" });
  });
});

describe("deadlines", () => {
  it("is closure start minus lead days in the client's timezone", () => {
    // 2026-12-24 14:00 UTC is 2026-12-25 00:00 in Brisbane.
    expect(implementationDeadline(new Date("2026-12-24T14:00:00Z"), "Australia/Brisbane", 3)).toBe("2026-12-22");
    expect(implementationDeadline(null, "Australia/Brisbane", 3)).toBeNull();
  });
  it("flags only what the dates say", () => {
    expect(deadlineState("2026-12-01", "2026-12-08", "ready_to_configure")).toBe("overdue");
    expect(deadlineState("2026-12-10", "2026-12-08", "assigned")).toBe("approaching");
    expect(deadlineState("2026-12-30", "2026-12-08", "assigned")).toBe("later");
    expect(deadlineState("2026-12-01", "2026-12-08", "configured")).toBeNull();
    expect(deadlineState(null, "2026-12-08", "assigned")).toBeNull();
  });
});

describe("calendar entries", () => {
  const payload = { operation: "closed", periods: [closed("a", "2026-12-24", "2026-12-28")] };
  const req = { id: "r1", clientId: "c1", businessName: "Acme", timezone: "Australia/Brisbane", implementationStatus: "assigned", closureStartsAt: new Date("2026-12-23T14:00:00Z"), payload };

  it("expands closures to days and adds a deadline marker", () => {
    const entries = buildEntries([req], { from: "2026-11-30", to: "2027-01-03", today: "2026-12-08", leadDays: 3 });
    const closures = entries.filter((e) => e.type === "closure").map((e) => e.date);
    expect(closures).toEqual(["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    const deadline = entries.find((e) => e.type === "deadline");
    expect(deadline?.date).toBe("2026-12-21");
  });
  it("clips to the visible range", () => {
    const entries = buildEntries([req], { from: "2026-12-26", to: "2026-12-31", today: "2026-12-08", leadDays: 3 });
    expect(entries.every((e) => e.date >= "2026-12-26")).toBe(true);
    expect(entries.some((e) => e.type === "deadline")).toBe(false);
  });
  it("tolerates garbage payloads", () => {
    expect(periodsFromPayload({ periods: "nope" })).toEqual([]);
    expect(periodsFromPayload(null)).toEqual([]);
    expect(periodsFromPayload({})).toEqual([]);
  });
});

describe("grouping", () => {
  it("shows up to three then counts the rest", () => {
    expect(groupDay([1, 2, 3])).toEqual({ shown: [1, 2, 3], more: 0 });
    expect(groupDay([1, 2, 3, 4, 5])).toEqual({ shown: [1, 2, 3], more: 2 });
  });
  it("groups by date", () => {
    const m = entriesByDate([{ date: "a" }, { date: "b" }, { date: "a" }]);
    expect(m.get("a")).toHaveLength(2);
  });
});

describe("own closure", () => {
  it("returns null for empty drafts and finds the next closed period", () => {
    expect(nextOwnClosure({}, "2026-12-08")).toBeNull();
    const next = nextOwnClosure({ periods: [closed("x", "2026-12-24", "2026-12-28")] }, "2026-12-08");
    expect(next).toEqual({ label: "Closed", startDate: "2026-12-24", endDate: "2026-12-27" });
    expect(nextOwnClosure({ periods: [closed("x", "2026-12-24", "2026-12-28")] }, "2027-01-10")).toBeNull();
  });
});

describe("closure ranges", () => {
  const mk = (id: string, name: string, dates: string[], state: "closed" | "closes" | "reopens" | "reduced" = "closed") =>
    dates.map((date, i) => ({ type: "closure" as const, date, requestId: id, clientId: id, customer: name, status: "assigned", state: i === 0 && state === "closed" ? ("closes" as const) : state }));
  const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => `2026-12-${String(Number(from) + i).padStart(2, "0")}`);

  it("collapses 10 consecutive days into one range", () => {
    const ranges = groupClosureRanges(mk("r1", "Harbourside Dental", [...days("24", 8), "2027-01-01", "2027-01-02"]));
    expect(ranges).toHaveLength(1);
    expect(ranges[0]).toMatchObject({ firstDate: "2026-12-24", lastDate: "2027-01-02", days: 10, startState: "closes" });
    expect(rangeSummary(ranges[0])).toContain("10 days");
  });
  it("splits on gaps and keeps requests apart", () => {
    const entries = [...mk("r1", "A", ["2026-12-24", "2026-12-25", "2026-12-28"]), ...mk("r2", "B", ["2026-12-25"])];
    const ranges = groupClosureRanges(entries);
    expect(ranges.map((r) => [r.customer, r.firstDate, r.lastDate])).toEqual([
      ["A", "2026-12-24", "2026-12-25"],
      ["B", "2026-12-25", "2026-12-25"],
      ["A", "2026-12-28", "2026-12-28"],
    ]);
  });
  it("does not merge reduced hours with closed days and ignores deadlines", () => {
    const entries = [...mk("r1", "A", ["2026-12-24"], "closed"), ...mk("r1", "A", ["2026-12-25"], "reduced"), { type: "deadline" as const, date: "2026-12-21", requestId: "r1", clientId: "r1", customer: "A", status: "assigned", overdue: false }];
    const ranges = groupClosureRanges(entries);
    expect(ranges.map((r) => r.kind)).toEqual(["closed", "reduced"]);
  });
  it("builds one bar per week row with continuation flags", () => {
    const [range] = groupClosureRanges(mk("r1", "A", [...days("24", 8), "2027-01-01", "2027-01-02"]));
    const weeks = monthGrid("2026-12").map((w) => w.map((d) => d.date));
    const bars = weeks.map((w) => buildWeekBars([range], w));
    // 24 Dec is a Thursday in the week starting 21 Dec; the closure runs into the week of 28 Dec.
    const withBars = bars.filter((b) => b.length > 0);
    expect(withBars.length).toBe(2);
    expect(withBars[0][0]).toMatchObject({ startCol: 3, endCol: 6, continuesBefore: false, continuesAfter: true });
    expect(withBars[1][0]).toMatchObject({ startCol: 0, endCol: 5, continuesBefore: true, continuesAfter: false });
  });
  it("packs overlaps into lanes and counts overflow past three lanes", () => {
    const entries = ["a", "b", "c", "d", "e"].flatMap((id) => mk(id, id.toUpperCase(), ["2026-12-22", "2026-12-23"]));
    const week = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];
    const bars = buildWeekBars(groupClosureRanges(entries), week);
    expect(bars.map((b) => b.lane)).toEqual([0, 1, 2, 3, 4]);
    const overflow = overflowByColumn(bars);
    expect(overflow[1]).toHaveLength(2);
    expect(overflow[0]).toHaveLength(0);
    // A later, non-overlapping range reuses lane 0.
    const later = groupClosureRanges([...mk("a", "A", ["2026-12-21"]), ...mk("b", "B", ["2026-12-23"])]);
    expect(buildWeekBars(later, week).map((b) => b.lane)).toEqual([0, 0]);
  });
});
