import { describe, expect, it } from "vitest";
import { activeHint, CHAPTERS, HINTS, type Scene } from "@/components/portal/guidance/registry";
import { callChoiceOf, closureOf, closedSentence, daysFromPeriod, daysOf, daysProblem, forwardNumberOf, periodFromDays, suggestedDays, wantsGreeting, withCalls, withClosure } from "@/components/portal/plan/plan-logic";
import { emptyDraft } from "@/lib/portal/schema";

const tz = "Australia/Sydney";
const ctx = { timezone: tz, today: "2027-12-01" };
const days = { first: "2027-12-24", last: "2028-01-02", closeAt: null, reopenAt: null };
let n = 0;
const id = () => `id-${++n}`;

describe("closure dates", () => {
  it("builds a period that reopens on the day after the last closed day, and reads it back", () => {
    const p = periodFromDays(days, { id: "a", label: "x", holidayId: null });
    expect(p).toMatchObject({ kind: "closed", startDate: "2027-12-24", startTime: "00:00", endDate: "2028-01-03", endTime: "00:00" });
    expect(daysFromPeriod(p)).toEqual(days);
    const timed = periodFromDays({ ...days, closeAt: "17:00", reopenAt: "08:30" }, { id: "a", label: "x", holidayId: null });
    expect(daysFromPeriod(timed)).toEqual({ ...days, closeAt: "17:00", reopenAt: "08:30" });
  });

  it("starts from the campaign's days, never in the past, and from nothing once the campaign is over", () => {
    expect(suggestedDays({ periodStart: "2027-12-24", periodEnd: "2028-01-02" }, "2027-12-01")).toMatchObject({ first: "2027-12-24", last: "2028-01-02" });
    expect(suggestedDays({ periodStart: "2027-12-24", periodEnd: "2028-01-02" }, "2027-12-30")?.first).toBe("2027-12-30");
    expect(suggestedDays({ periodStart: "2027-12-24", periodEnd: "2028-01-02" }, "2028-02-01")).toBeNull();
    expect(daysOf(emptyDraft(), { periodStart: "2027-12-24", periodEnd: "2028-01-02" }, "2027-12-01")).toMatchObject({ first: "2027-12-24" });
  });

  it("explains why dates can't be used", () => {
    const d = emptyDraft();
    expect(daysProblem(null, d, ctx)).toMatch(/first and last/);
    expect(daysProblem({ ...days, first: "2027-01-01", last: "2027-01-05" }, d, ctx)).toMatch(/passed/);
    expect(daysProblem({ ...days, last: "2028-03-30" }, d, ctx)).toMatch(/62 days/);
    expect(daysProblem(days, d, ctx)).toBeNull();
  });

  it("flags a clash with another arrangement on the request but not with itself", () => {
    const base = withClosure(emptyDraft(), days, id);
    expect(daysProblem(days, base, ctx)).toBeNull(); // editing the same closure
    const other = { ...base, periods: [...base.periods, { ...base.periods[0], id: "other", kind: "reduced_hours" as const, startDate: "2027-12-28", endDate: "2027-12-29", dailyOpen: "09:00", dailyClose: "12:00", startTime: "", endTime: "" }] };
    expect(daysProblem(days, other, ctx)).toMatch(/overlap/);
  });
});

describe("editing the draft", () => {
  it("adds one closure, edits it in place and keeps other arrangements", () => {
    const first = withClosure(emptyDraft(), days, id);
    expect(first.operation).toBe("closed");
    expect(first.periods).toHaveLength(1);
    const edited = withClosure(first, { ...days, last: "2028-01-04" }, id);
    expect(edited.periods).toHaveLength(1);
    expect(edited.periods[0].id).toBe(first.periods[0].id);
    const withOther = { ...edited, periods: [...edited.periods, { ...edited.periods[0], id: "keep", startDate: "2028-03-01", endDate: "2028-03-02" }] };
    const again = withClosure(withOther, days, id);
    expect(again.periods.map((p) => p.id)).toEqual([first.periods[0].id, "keep"]);
  });

  it("writes the call choice to the request and the closure so they always agree", () => {
    const d = withCalls(withClosure(emptyDraft(), days, id), "forward", "0412 345 678");
    expect(d.callOption).toBe("forward");
    expect(closureOf(d)?.calls).toEqual({ option: "forward", forwardNumber: "0412 345 678", instructions: "" });
    expect(callChoiceOf(d)).toBe("forward");
    expect(forwardNumberOf(d)).toBe("0412 345 678");
    expect(wantsGreeting(d)).toBe(false);
    const back = withCalls(d, "greeting_voicemail", "x");
    expect(back.forwardNumber).toBe("");
    expect(wantsGreeting(back)).toBe(true);
    expect(wantsGreeting(withCalls(back, "recommend", ""))).toBe(false);
  });

  it("describes a closure in plain words", () => {
    expect(closedSentence(days)).toMatchObject({ length: 10 });
    expect(closedSentence(days).back).toMatch(/Monday 3 January 2028/);
  });
});

describe("guidance registry", () => {
  const scene = (s: Partial<Scene>): Scene => ({ view: "calendar", planStep: null, demo: false, ...s });

  it("shows one hint at a time, matched to where the customer is", () => {
    expect(activeHint(scene({}), new Set())?.id).toBe("start");
    expect(activeHint(scene({ view: "plan", planStep: 2 }), new Set())?.id).toBe("calls");
    expect(activeHint(scene({ view: "help" }), new Set())).toBeNull();
  });

  it("doesn't repeat a dismissed hint, and never shows hints on the tour's demonstration", () => {
    expect(activeHint(scene({}), new Set(["start"]))).toBeNull();
    expect(activeHint(scene({ view: "plan", planStep: 1, demo: true }), new Set())).toBeNull();
  });

  it("covers every tour chapter once, each with its own target, in the agreed order", () => {
    expect(CHAPTERS.map((c) => c.target)).toEqual(["plan-closure-button", "closure-calendar", "wizard-date-selection", "wizard-call-handling", "wizard-greeting", "wizard-review", "request-status", "help-and-support"]);
    expect(new Set(HINTS.map((h) => h.id)).size).toBe(HINTS.length);
  });
});
