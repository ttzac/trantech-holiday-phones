import { describe, expect, it } from "vitest";
import { applyOverlapFix, findOverlap, overlapFixes, overlappingIds, overlappingWith, trimPeriod } from "@/lib/portal/overlap";
import { emptyDraft, validateForSubmit, type Period } from "@/lib/portal/schema";

const tz = "Australia/Brisbane";
const closed = (id: string, startDate: string, startTime: string, endDate: string, endTime: string, label = ""): Period => ({ id, kind: "closed", label, holidayId: null, startDate, startTime, endDate, endTime, dailyOpen: "", dailyClose: "" });
const reduced = (id: string, startDate: string, endDate: string, dailyOpen = "09:00", dailyClose = "13:00"): Period => ({ id, kind: "reduced_hours", label: "", holidayId: null, startDate, startTime: "", endDate, endTime: "", dailyOpen, dailyClose });
let n = 0;
const newId = () => `new-${++n}`;

const ctx = { timezone: tz, campaignStart: "2030-12-24", campaignEnd: "2031-01-02", today: "2030-12-01", allowedLocationIds: [], allowedPhoneSystemIds: [] };
const valid = (periods: Period[]) =>
  !validateForSubmit({ ...emptyDraft(), operation: "custom", callOption: "greeting_only", greetingText: "We are closed for the break.", contactName: "Jo", contactEmail: "jo@example.com", periods }, ctx).issues.length;

describe("findOverlap", () => {
  it("finds the clashing pair, earliest first", () => {
    const a = closed("a", "2030-12-24", "17:00", "2030-12-29", "08:30");
    const b = closed("b", "2030-12-28", "00:00", "2031-01-02", "08:30");
    expect(findOverlap([b, a], tz)).toEqual({ a, b });
    expect(overlappingIds([a, b], tz)).toEqual(new Set(["a", "b"]));
  });
  it("ignores ranges that only touch, and incomplete ones", () => {
    const a = closed("a", "2030-12-24", "17:00", "2030-12-29", "08:30");
    const b = closed("b", "2030-12-29", "08:30", "2030-12-30", "08:30");
    expect(findOverlap([a, b, closed("c", "", "", "", "")], tz)).toBeNull();
  });
});

describe("overlapFixes", () => {
  it("combines two closures into one covering both", () => {
    const a = closed("a", "2030-12-24", "17:00", "2030-12-29", "08:30", "Christmas");
    const b = closed("b", "2030-12-28", "00:00", "2031-01-02", "08:30");
    const fixes = overlapFixes(a, b, tz, newId);
    expect(fixes[0].id).toBe("merge");
    const result = applyOverlapFix([a, b], a, b, fixes[0]);
    expect(result).toEqual([{ ...a, endDate: "2031-01-02", endTime: "08:30" }]);
    expect(valid(result)).toBe(true);
  });
  it("offers to remove a range that sits entirely inside another", () => {
    const a = closed("a", "2030-12-24", "17:00", "2031-01-02", "08:30");
    const b = closed("b", "2030-12-25", "00:00", "2030-12-26", "00:00");
    const fix = overlapFixes(a, b, tz, newId).find((f) => f.id === "keep-a")!;
    expect(fix.title).toMatch(/^Remove/);
    expect(applyOverlapFix([a, b], a, b, fix)).toEqual([a]);
  });
  it("splits a closure around one it must not cover", () => {
    const outer = closed("a", "2030-12-24", "17:00", "2031-01-02", "08:30");
    const inner = closed("b", "2030-12-27", "08:30", "2030-12-28", "08:30");
    const pieces = trimPeriod(outer, inner, tz, newId);
    expect(pieces.map((p) => [p.startDate, p.startTime, p.endDate, p.endTime])).toEqual([
      ["2030-12-24", "17:00", "2030-12-27", "08:30"],
      ["2030-12-28", "08:30", "2031-01-02", "08:30"],
    ]);
  });
  it("prefers keeping the closure when it clashes with reduced hours, and the result is valid", () => {
    const r = reduced("a", "2030-12-23", "2031-01-05");
    const c = closed("b", "2030-12-24", "17:00", "2030-12-29", "08:30");
    const fixes = overlapFixes(r, c, tz, newId);
    expect(fixes.map((f) => f.id)).toEqual(["keep-b", "keep-a"]);
    const result = applyOverlapFix([r, c], r, c, fixes[0]);
    expect(result.map((p) => [p.kind, p.startDate, p.endDate])).toEqual([
      ["reduced_hours", "2030-12-23", "2030-12-23"],
      ["closed", "2030-12-24", "2030-12-29"],
      ["reduced_hours", "2030-12-30", "2031-01-05"],
    ]);
    expect(valid(result)).toBe(true);
    expect(valid(applyOverlapFix([r, c], r, c, fixes[1]))).toBe(true);
  });
  it("only combines reduced hours when the daily hours match", () => {
    expect(overlapFixes(reduced("a", "2030-12-24", "2030-12-28"), reduced("b", "2030-12-27", "2030-12-30"), tz, newId)[0].id).toBe("merge");
    expect(overlapFixes(reduced("a", "2030-12-24", "2030-12-28"), reduced("b", "2030-12-27", "2030-12-30", "10:00"), tz, newId).map((f) => f.id)).not.toContain("merge");
  });
});

describe("overlappingWith", () => {
  const shutdown = closed("s", "2026-12-24", "00:00", "2027-01-03", "00:00");
  it("returns only the records the new dates share time with", () => {
    const other = closed("o", "2027-02-01", "00:00", "2027-02-02", "00:00");
    expect(overlappingWith(reduced("h", "2026-12-29", "2026-12-29"), [shutdown, other], tz).map((p) => p.id)).toEqual(["s"]);
  });
  it("treats back-to-back ranges as not overlapping", () => {
    expect(overlappingWith(closed("n", "2027-01-03", "00:00", "2027-01-05", "00:00"), [shutdown], tz)).toEqual([]);
  });
  it("returns nothing while the new dates are incomplete", () => {
    expect(overlappingWith(closed("x", "", "", "", ""), [shutdown], tz)).toEqual([]);
  });
});
