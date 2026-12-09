import { describe, expect, it } from "vitest";
import { emptyDraft, type Draft, type Period } from "@/lib/portal/schema";
import { isEmptyPlan, ownStatuses, planDiffers, validateOwnHours, validateOwnPlan } from "@/lib/staff/own-hours-logic";

const tz = "Australia/Brisbane";
const closed = (id: string, startDate: string, endDate: string): Period => ({ id, kind: "closed", label: "Christmas", holidayId: null, startDate, startTime: "17:00", endDate, endTime: "08:30", dailyOpen: "", dailyClose: "" });
const withPeriods = (periods: Period[], extra: Partial<Draft> = {}): Draft => ({ ...emptyDraft(), periods, ...extra });

describe("validateOwnPlan", () => {
  it("accepts an empty plan", () => {
    expect(validateOwnPlan(emptyDraft(), tz)).toEqual([]);
  });
  it("needs call handling once there is a closure", () => {
    const issues = validateOwnPlan(withPeriods([closed("a", "2026-12-24", "2027-01-04")]), tz);
    expect(issues.map((i) => i.path)).toContain("callOption");
  });
  it("accepts a closure with a greeting", () => {
    const d = withPeriods([closed("a", "2026-12-24", "2027-01-04")], { callOption: "greeting_voicemail", greetingText: "Thanks for calling TranTech, we are closed for Christmas." });
    expect(validateOwnPlan(d, tz)).toEqual([]);
  });
  it("does not reject periods already in the past", () => {
    const d = withPeriods([closed("a", "2020-12-24", "2021-01-04")], { callOption: "greeting_only", greetingText: "We are closed for the holidays, back soon." });
    expect(validateOwnPlan(d, tz)).toEqual([]);
  });
  it("flags overlapping ranges", () => {
    const d = withPeriods([closed("a", "2026-12-24", "2027-01-04"), closed("b", "2026-12-30", "2027-01-10")], { callOption: "existing" });
    expect(validateOwnPlan(d, tz).some((i) => i.path === "periods")).toBe(true);
  });
});

describe("planDiffers / isEmptyPlan", () => {
  it("ignores wizard step and contact details", () => {
    const a = withPeriods([closed("a", "2026-12-24", "2027-01-04")]);
    expect(planDiffers(a, { ...a, step: 3, contactName: "x" })).toBe(false);
  });
  it("sees a changed arrangement", () => {
    const a = withPeriods([closed("a", "2026-12-24", "2027-01-04")]);
    expect(planDiffers(a, withPeriods([closed("a", "2026-12-24", "2027-01-05")]))).toBe(true);
  });
  it("knows an empty plan", () => {
    expect(isEmptyPlan(emptyDraft())).toBe(true);
    expect(isEmptyPlan(withPeriods([closed("a", "2026-12-24", "2027-01-04")]))).toBe(false);
  });
});

describe("validateOwnHours", () => {
  it("requires times unless closed, and open before close", () => {
    expect(validateOwnHours([{ weekday: 0, isClosed: true, opens: null, closes: null }])).toEqual({});
    expect(validateOwnHours([{ weekday: 1, isClosed: false, opens: null, closes: null }])[1]).toBeTruthy();
    expect(validateOwnHours([{ weekday: 2, isClosed: false, opens: "17:00", closes: "09:00" }])[2]).toBeTruthy();
    expect(validateOwnHours([{ weekday: 3, isClosed: false, opens: "09:00", closes: "17:00" }])).toEqual({});
  });
  it("rejects bad weekdays and duplicates", () => {
    expect(validateOwnHours([{ weekday: 7, isClosed: true, opens: null, closes: null }])[7]).toBeTruthy();
    expect(Object.keys(validateOwnHours([{ weekday: 1, isClosed: true, opens: null, closes: null }, { weekday: 1, isClosed: true, opens: null, closes: null }]))).toContain("1");
  });
});

describe("ownStatuses", () => {
  const p = closed("a", "2026-12-24", "2027-01-04");
  it("is unsaved until it is in a saved revision", () => {
    expect(ownStatuses([p], null, null).a).toBe("draft");
  });
  it("is saved when in the latest revision only", () => {
    expect(ownStatuses([p], [p], null).a).toBe("requested");
  });
  it("is applied only when in the applied revision", () => {
    expect(ownStatuses([p], [p], [p]).a).toBe("confirmed");
    expect(ownStatuses([p], [p], [closed("a", "2026-12-24", "2027-01-03")]).a).toBe("requested");
  });
});
