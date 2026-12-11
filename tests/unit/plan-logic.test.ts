import { describe, expect, it } from "vitest";
import { activeHint, CHAPTERS, HINTS, type Scene } from "@/components/portal/guidance/registry";
import {
  callProblems,
  closedSentence,
  closuresOf,
  commitWorking,
  daysFromPeriod,
  mirrorPrimary,
  newWorking,
  periodFromDays,
  primaryClosure,
  removeClosure,
  suggestedDays,
  wantsGreetingFor,
  workingFrom,
  workingProblem,
  type ClosureDays,
  type Working,
} from "@/components/portal/plan/plan-logic";
import { buildBrief } from "@/lib/requests/brief";
import { draftNeedsRequestGreeting, draftSchema, emptyDraft, greetingForPeriod, MAX_PERIODS, validateForSubmit, type Draft } from "@/lib/portal/schema";

const tz = "Australia/Sydney";
const ctx = { timezone: tz, today: "2027-12-01" };
const campaign = { periodStart: "2027-12-24", periodEnd: "2028-01-02" };
const christmas: ClosureDays = { first: "2027-12-24", last: "2028-01-02", closeAt: null, reopenAt: null };
const easter: ClosureDays = { first: "2028-04-14", last: "2028-04-17", closeAt: null, reopenAt: null };
let n = 0;
const id = () => `id-${++n}`;

function work(draft: Draft, days: ClosureDays | null, over: Partial<Working> = {}): Working {
  return { ...newWorking(draft, campaign, ctx.today, id), days, greeting: { text: "Thanks for calling. We are closed for the holidays.", edited: false }, ...over };
}
const validateCtx = { timezone: tz, campaignStart: campaign.periodStart, campaignEnd: campaign.periodEnd, today: ctx.today, allowedLocationIds: [], allowedPhoneSystemIds: [] };

describe("closure dates", () => {
  it("builds a period that reopens on the day after the last closed day, and reads it back", () => {
    const p = periodFromDays(christmas, { id: "a", label: "x", holidayId: null });
    expect(p).toMatchObject({ kind: "closed", startDate: "2027-12-24", startTime: "00:00", endDate: "2028-01-03", endTime: "00:00" });
    expect(daysFromPeriod(p)).toEqual(christmas);
    const timed = periodFromDays({ ...christmas, closeAt: "17:00", reopenAt: "08:30" }, { id: "a", label: "x", holidayId: null });
    expect(daysFromPeriod(timed)).toEqual({ ...christmas, closeAt: "17:00", reopenAt: "08:30" });
  });

  it("starts the first closure from the campaign's days, never in the past, and any other one empty", () => {
    expect(suggestedDays(campaign, "2027-12-01")).toMatchObject({ first: "2027-12-24", last: "2028-01-02" });
    expect(suggestedDays(campaign, "2027-12-30")?.first).toBe("2027-12-30");
    expect(suggestedDays(campaign, "2028-02-01")).toBeNull();
    const empty = emptyDraft();
    expect(newWorking(empty, campaign, ctx.today, id).days).toMatchObject({ first: "2027-12-24" });
    const one = commitWorking(empty, work(empty, christmas));
    const second = newWorking(one, campaign, ctx.today, id);
    expect(second.days).toBeNull();
    // Nothing is carried over from the closure before it.
    expect(second.option).toBe("greeting_voicemail");
    expect(second.forwardNumber).toBe("");
  });

  it("explains why dates can't be used", () => {
    const d = emptyDraft();
    const w = work(d, null);
    expect(workingProblem(w, d, ctx)).toMatch(/first and last day/);
    expect(workingProblem({ ...w, days: { ...christmas, first: "2028-01-05", last: "2028-01-01" } }, d, ctx)).toMatch(/on or after/);
    expect(workingProblem({ ...w, days: { ...christmas, first: "2027-01-01", last: "2027-01-05" } }, d, ctx)).toMatch(/passed/);
    expect(workingProblem({ ...w, days: { ...christmas, last: "2028-03-30" } }, d, ctx)).toMatch(/62 days/);
    expect(workingProblem({ ...w, days: christmas }, d, ctx)).toBeNull();
  });

  it("names the clashing closure by its dates, excludes the one being edited, and allows adjacent days", () => {
    const base = commitWorking(emptyDraft(), work(emptyDraft(), christmas));
    const w = work(base, { ...christmas, first: "2028-01-02", last: "2028-01-05" });
    expect(workingProblem(w, base, ctx)).toBe("You've already planned a closure for 24 December 2027 to 2 January 2028. Please choose dates that don't overlap.");
    const editing = workingFrom(base, closuresOf(base)[0]);
    expect(workingProblem(editing, base, ctx)).toBeNull();
    // The day after the last closed day is open again, so the next closure may start there.
    expect(workingProblem(work(base, { ...christmas, first: "2028-01-03", last: "2028-01-06" }), base, ctx)).toBeNull();
    // Contained and identical ranges clash too.
    expect(workingProblem(work(base, christmas), base, ctx)).toMatch(/already planned/);
    expect(workingProblem(work(base, { ...christmas, first: "2027-12-26", last: "2027-12-27" }), base, ctx)).toMatch(/already planned/);
  });

  it("flags a clash with reduced hours in plain words", () => {
    const base = { ...emptyDraft(), periods: [{ id: "r", kind: "reduced_hours" as const, label: "", holidayId: null, startDate: "2028-04-15", startTime: "", endDate: "2028-04-16", endTime: "", dailyOpen: "09:00", dailyClose: "12:00" }] };
    expect(workingProblem(work(base, easter), base, ctx)).toMatch(/different opening hours/);
  });
});

describe("several closures, each with its own calls and greeting", () => {
  it("adds closures without touching each other, in date order, and edits by identity", () => {
    const a = commitWorking(emptyDraft(), work(emptyDraft(), christmas, { option: "forward", forwardNumber: "0412 345 678", greeting: { text: "Christmas greeting wording here.", edited: true } }));
    const b = commitWorking(a, work(a, easter, { option: "greeting_only", greeting: { text: "Easter greeting wording here.", edited: true } }));
    expect(b.periods).toHaveLength(2);
    const [xmas, eas] = closuresOf(b);
    expect(xmas.startDate < eas.startDate).toBe(true);
    expect(xmas.calls).toMatchObject({ option: "forward", forwardNumber: "0412 345 678", greetingText: "Christmas greeting wording here." });
    expect(eas.calls).toMatchObject({ option: "greeting_only", forwardNumber: "", greetingText: "Easter greeting wording here." });

    // Changing one closure by id leaves the other exactly as it was.
    const edit = { ...workingFrom(b, eas), days: { ...easter, last: "2028-04-18" } };
    const c = commitWorking(b, edit);
    expect(c.periods).toHaveLength(2);
    expect(c.periods.find((p) => p.id === xmas.id)).toEqual(xmas);
    expect(c.periods.find((p) => p.id === eas.id)?.endDate).toBe("2028-04-19");
  });

  it("is idempotent: committing the same closure twice never creates a duplicate", () => {
    const w = work(emptyDraft(), christmas);
    const once = commitWorking(emptyDraft(), w);
    expect(commitWorking(once, w).periods).toHaveLength(1);
  });

  it("keeps non-closure arrangements untouched", () => {
    const reduced = { id: "r", kind: "reduced_hours" as const, label: "Short day", holidayId: null, startDate: "2028-03-01", startTime: "", endDate: "2028-03-01", endTime: "", dailyOpen: "09:00", dailyClose: "12:00" };
    const base = { ...emptyDraft(), operation: "reduced" as const, periods: [reduced] };
    const next = commitWorking(base, work(base, christmas));
    expect(next.periods.find((p) => p.id === "r")).toEqual(reduced);
    expect(next.operation).toBe("custom");
    expect(removeClosure(next, closuresOf(next)[0].id).periods).toEqual([reduced]);
    expect(removeClosure(next, closuresOf(next)[0].id).operation).toBe("reduced");
  });

  it("mirrors the EARLIEST closure to the request-level fields, deterministically", () => {
    const a = commitWorking(emptyDraft(), work(emptyDraft(), easter, { option: "forward", forwardNumber: "0412 345 678", greeting: { text: "Easter forwarding wording.", edited: true } }));
    expect(a.callOption).toBe("forward");
    const b = commitWorking(a, work(a, christmas, { option: "greeting_voicemail", greeting: { text: "Christmas greeting wording here.", edited: true } }));
    // Christmas starts first, so it becomes the primary: the mirror follows it.
    expect(primaryClosure(b)?.startDate).toBe("2027-12-24");
    expect(b).toMatchObject({ callOption: "greeting_voicemail", forwardNumber: "", greetingText: "Christmas greeting wording here.", greetingMode: "custom", greetingAudio: null });
    // The other closure is not changed by that.
    expect(closuresOf(b)[1].calls).toMatchObject({ option: "forward", forwardNumber: "0412 345 678", greetingText: "Easter forwarding wording." });
    expect(mirrorPrimary(b)).toEqual(b);
    // Removing the primary hands the mirror to the next closure.
    const c = removeClosure(b, closuresOf(b)[0].id);
    expect(c).toMatchObject({ callOption: "forward", forwardNumber: "0412 345 678", greetingText: "Easter forwarding wording." });
  });

  it("never lets the request-level greeting overwrite a closure's own", () => {
    const own = "Our own words for the second closure.";
    const a = commitWorking(emptyDraft(), work(emptyDraft(), christmas));
    const b = commitWorking(a, work(a, easter, { greeting: { text: own, edited: true } }));
    const second = closuresOf(b)[1];
    expect(greetingForPeriod({ ...b, greetingText: "something else" }, second)).toEqual({ text: own, own: true });
    // A closure saved before closures had their own greeting uses the request's.
    expect(greetingForPeriod({ ...b, greetingText: "request wording" }, { ...second, calls: { option: "greeting_voicemail", forwardNumber: "", instructions: "" } })).toEqual({ text: "request wording", own: false });
  });

  it("asks for a number and wording only where they matter", () => {
    const d = emptyDraft();
    expect(callProblems(work(d, christmas, { option: "forward", forwardNumber: "" })).forwardNumber).toMatch(/phone number/);
    expect(callProblems(work(d, christmas, { option: "forward", forwardNumber: "12" })).forwardNumber).toBeTruthy();
    expect(callProblems(work(d, christmas, { option: "forward", forwardNumber: "0412 345 678" }))).toEqual({});
    expect(callProblems(work(d, christmas, { greeting: { text: "short", edited: true } })).greeting).toMatch(/greeting/);
    expect(callProblems(work(d, christmas, { option: "recommend", greeting: { text: "", edited: false } }))).toEqual({});
    expect(wantsGreetingFor("forward")).toBe(false);
    expect(wantsGreetingFor("greeting_only")).toBe(true);
  });

  it("opens a closure saved before per-closure greetings with its request-level wording", () => {
    const legacy = {
      ...emptyDraft(),
      operation: "closed" as const,
      callOption: "greeting_voicemail" as const,
      greetingMode: "custom" as const,
      greetingText: "Old request-level greeting text.",
      greetingEdited: true,
      periods: [{ ...periodFromDays(christmas, { id: "old", label: "Holiday closure", holidayId: null }), calls: { option: "greeting_voicemail" as const, forwardNumber: "", instructions: "" } }],
    };
    expect(workingFrom(legacy, legacy.periods[0]).greeting).toEqual({ text: "Old request-level greeting text.", edited: true });
    expect(workingFrom({ ...legacy, greetingMode: "audio" }, legacy.periods[0]).greeting).toBeNull();
  });

  it("treats a saved greeting as the customer's own only if it differs from what we'd suggest", () => {
    const d = commitWorking(emptyDraft(), work(emptyDraft(), christmas, { greeting: { text: "Suggested wording for these days.", edited: false } }));
    const p = closuresOf(d)[0];
    expect(workingFrom(d, p, "Suggested wording for these days.").greeting?.edited).toBe(false);
    expect(workingFrom(d, p, "Something we would write today.").greeting?.edited).toBe(true);
    expect(workingFrom(d, p).greeting?.edited).toBe(true);
  });

  it("describes a closure in plain words", () => {
    expect(closedSentence(christmas)).toMatchObject({ length: 10 });
    expect(closedSentence(christmas).back).toMatch(/Monday 3 January 2028/);
  });
});

describe("submission checks", () => {
  const twoClosures = () => {
    const a = commitWorking(emptyDraft(), work(emptyDraft(), christmas, { greeting: { text: "Christmas greeting wording here.", edited: true } }));
    return commitWorking(a, work(a, easter, { option: "forward", forwardNumber: "0412 345 678", greeting: { text: "Easter standard wording text.", edited: false } }));
  };

  it("accepts several closures, each complete", () => {
    expect(validateForSubmit(twoClosures(), validateCtx).issues).toEqual([]);
  });

  it("checks each closure's greeting on its own", () => {
    const d = twoClosures();
    const broken = { ...d, periods: d.periods.map((p, i) => (i === 0 ? { ...p, calls: { ...p.calls!, greetingText: "short" } } : p)) };
    const issues = validateForSubmit(broken, validateCtx).issues;
    expect(issues.some((i) => i.path === "periods.0.calls.greetingText" && i.step === 3)).toBe(true);
  });

  it("falls back to the request-level greeting only for closures without their own", () => {
    const legacy = { ...twoClosures(), greetingText: "", periods: twoClosures().periods.map((p) => ({ ...p, calls: { ...p.calls!, greetingText: undefined } })) };
    expect(draftNeedsRequestGreeting(legacy)).toBe(true);
    expect(validateForSubmit(legacy, validateCtx).issues.some((i) => i.path === "greetingText")).toBe(true);
    expect(draftNeedsRequestGreeting(twoClosures())).toBe(false);
  });

  it("rejects overlapping closures and bad forwarding numbers", () => {
    const d = twoClosures();
    const overlapping = { ...d, periods: d.periods.map((p, i) => (i === 1 ? { ...p, startDate: "2027-12-30", endDate: "2028-01-05" } : p)) };
    expect(validateForSubmit(overlapping, validateCtx).issues.some((i) => /overlap/.test(i.message))).toBe(true);
    const badNumber = { ...d, periods: d.periods.map((p, i) => (i === 1 ? { ...p, calls: { ...p.calls!, forwardNumber: "12" } } : p)) };
    expect(validateForSubmit(badNumber, validateCtx).issues.some((i) => i.path === "periods.1.calls.forwardNumber")).toBe(true);
  });

  it("keeps older payloads parseable and unchanged by the new optional field", () => {
    const old = { operation: "closed", periods: [{ id: "a", kind: "closed", startDate: "2027-12-24", startTime: "00:00", endDate: "2028-01-03", endTime: "00:00", calls: { option: "forward", forwardNumber: "0412345678", instructions: "" } }], callOption: "forward", forwardNumber: "0412345678", greetingText: "Old wording here." };
    const parsed = draftSchema.parse(old);
    expect(parsed.periods[0].calls).toEqual({ option: "forward", forwardNumber: "0412345678", instructions: "" });
    expect("greetingText" in parsed.periods[0].calls!).toBe(false);
    // An explicit empty greeting is kept distinct from a missing one.
    expect(draftSchema.parse({ periods: [{ id: "b", kind: "closed", calls: { option: "greeting_only", greetingText: "" } }] }).periods[0].calls?.greetingText).toBe("");
    expect(() => draftSchema.parse({ periods: Array.from({ length: MAX_PERIODS + 1 }, (_, i) => ({ id: String(i), kind: "closed" })) })).toThrow();
  });
});

describe("technician brief", () => {
  it("lists every closure with its own number and greeting, and never conflates them", () => {
    const a = commitWorking(emptyDraft(), work(emptyDraft(), christmas, { option: "forward", forwardNumber: "0412 345 678", greeting: { text: "Christmas forwarding wording.", edited: true } }));
    const d = commitWorking(a, work(a, easter, { option: "greeting_voicemail", greeting: { text: "Easter voicemail wording here.", edited: true } }));
    const text = buildBrief({ businessName: "Acme", campaignName: "Holidays", reference: "R1", clientMaxo: null, timezone: tz, revisionNumber: 1, greetingText: d.greetingText, draft: d, locations: [], phoneSystems: [] });
    expect(text).toContain("+61412345678");
    expect(text.match(/Forward to:/g)).toHaveLength(1);
    expect(text).toContain("Christmas forwarding wording.");
    expect(text).toContain("Easter voicemail wording here.");
    expect(text.indexOf("Christmas forwarding wording.")).toBeLessThan(text.indexOf("Easter voicemail wording here."));
  });
});

describe("guidance registry", () => {
  const scene = (s: Partial<Scene>): Scene => ({ view: "calendar", planStep: null, demo: false, ...s });

  it("shows one hint at a time, matched to where the customer is", () => {
    expect(activeHint(scene({}), new Set())?.id).toBe("start");
    expect(activeHint(scene({ view: "plan", planStep: 2 }), new Set())?.id).toBe("calls");
    expect(activeHint(scene({ view: "plan", planStep: 3 }), new Set())?.id).toBe("another");
    expect(activeHint(scene({ view: "help" }), new Set())).toBeNull();
  });

  it("doesn't repeat a dismissed hint (so a second closure never re-shows it), and never hints on the demonstration", () => {
    expect(activeHint(scene({}), new Set(["start"]))).toBeNull();
    expect(activeHint(scene({ view: "plan", planStep: 1 }), new Set(["dates"]))).toBeNull();
    expect(activeHint(scene({ view: "plan", planStep: 1, demo: true }), new Set())).toBeNull();
  });

  it("covers every tour chapter once, each with its own target, in the agreed order", () => {
    expect(CHAPTERS.map((c) => c.target)).toEqual(["plan-closure-button", "closure-calendar", "wizard-date-selection", "wizard-call-handling", "wizard-greeting", "wizard-review", "wizard-another", "request-status", "help-and-support"]);
    expect(new Set(HINTS.map((h) => h.id)).size).toBe(HINTS.length);
  });
});
