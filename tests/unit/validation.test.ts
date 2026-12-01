import { describe, expect, it } from "vitest";
import { renderTemplate, greetingVarsFromDraft } from "@/lib/greeting";
import { checkForwardingNumber } from "@/lib/phone";
import { holidayPeriod, shutdownPeriod } from "@/lib/portal/presets";
import { emptyDraft, isMaterialChange, validateForSubmit, type Draft } from "@/lib/portal/schema";
import { toCsv } from "@/lib/csv";
import { checklistFor } from "@/lib/requests/checklist";

const ctx = { timezone: "Australia/Brisbane", campaignStart: "2030-12-24", campaignEnd: "2031-01-02", today: "2030-12-01", allowedLocationIds: [], allowedPhoneSystemIds: [] };
const base = (patch: Partial<Draft>): Draft => ({ ...emptyDraft(), contactName: "Jo Citizen", contactEmail: "jo@example.com", ...patch });
const closed = (id: string, startDate: string, startTime: string, endDate: string, endTime: string) => ({ id, kind: "closed" as const, label: "", holidayId: null, startDate, startTime, endDate, endTime, dailyOpen: "", dailyClose: "" });

describe("validateForSubmit", () => {
  it("accepts 'open as normal' with just contact details", () => {
    expect(validateForSubmit(base({ operation: "normal" }), ctx).issues).toEqual([]);
  });
  it("requires an operating choice and contact details", () => {
    const r = validateForSubmit({ ...emptyDraft() }, ctx);
    expect(r.issues.map((i) => i.path)).toEqual(expect.arrayContaining(["operation", "contactName", "contactEmail"]));
  });
  it("rejects reopening before closing", () => {
    const d = base({ operation: "closed", callOption: "greeting_voicemail", greetingText: "We are closed for the break.", periods: [closed("a", "2030-12-24", "17:00", "2030-12-24", "09:00")] });
    expect(validateForSubmit(d, ctx).issues[0].path).toBe("periods.0.endTime");
  });
  it("rejects overlapping periods", () => {
    const d = base({
      operation: "closed",
      callOption: "greeting_only",
      greetingText: "We are closed for the break.",
      periods: [closed("a", "2030-12-24", "17:00", "2030-12-29", "08:30"), closed("b", "2030-12-28", "00:00", "2031-01-02", "08:30")],
    });
    expect(validateForSubmit(d, ctx).issues.some((i) => i.path === "periods")).toBe(true);
  });
  it("accepts back-to-back periods that touch but don't overlap", () => {
    const d = base({
      operation: "closed",
      callOption: "greeting_only",
      greetingText: "We are closed for the break.",
      periods: [closed("a", "2030-12-24", "17:00", "2030-12-29", "08:30"), closed("b", "2030-12-29", "08:30", "2030-12-30", "08:30")],
    });
    expect(validateForSubmit(d, ctx).issues).toEqual([]);
  });
  it("rejects dates in the past", () => {
    const d = base({ operation: "closed", callOption: "greeting_only", greetingText: "We are closed for the break.", periods: [closed("a", "2030-11-01", "17:00", "2030-11-02", "08:30")] });
    expect(validateForSubmit(d, ctx).issues[0].message).toMatch(/past/);
  });
  it("validates reduced hours", () => {
    const d = base({ operation: "reduced", callOption: "greeting_voicemail", greetingText: "We are on reduced hours this week.", periods: [{ ...closed("a", "2030-12-29", "", "2030-12-31", ""), kind: "reduced_hours", dailyOpen: "13:00", dailyClose: "09:00" }] });
    expect(validateForSubmit(d, ctx).issues[0].path).toBe("periods.0.dailyClose");
  });
  it("requires a valid forwarding destination", () => {
    const d = base({ operation: "closed", callOption: "forward", forwardNumber: "1900 123 456", periods: [closed("a", "2030-12-24", "17:00", "2031-01-02", "08:30")] });
    expect(validateForSubmit(d, ctx).issues.map((i) => i.path)).toContain("forwardNumber");
  });
  it("needs greeting wording unless TranTech is asked to write it", () => {
    const d = base({ operation: "closed", callOption: "greeting_voicemail", greetingText: "", periods: [closed("a", "2030-12-24", "17:00", "2031-01-02", "08:30")] });
    expect(validateForSubmit(d, ctx).issues.map((i) => i.path)).toContain("greetingText");
    expect(validateForSubmit({ ...d, greetingMode: "assist" }, ctx).issues).toEqual([]);
  });
  it("rejects locations outside the invitation's scope", () => {
    const d = base({ operation: "normal", scope: { mode: "selected", locationIds: ["11111111-1111-4111-8111-111111111111"], phoneSystemIds: [] } });
    expect(validateForSubmit(d, ctx).issues.map((i) => i.path)).toContain("scope");
  });
});

describe("isMaterialChange", () => {
  it("ignores contact-only edits but not schedule edits", () => {
    const a = base({ operation: "closed", periods: [closed("a", "2030-12-24", "17:00", "2031-01-02", "08:30")] });
    expect(isMaterialChange(a, { ...a, contactPhone: "0400 000 000", notes: "thanks" })).toBe(false);
    expect(isMaterialChange(a, { ...a, periods: [closed("a", "2030-12-24", "12:00", "2031-01-02", "08:30")] })).toBe(true);
    expect(isMaterialChange(null, a)).toBe(true);
  });
});

describe("forwarding numbers", () => {
  it.each([
    ["0412 345 678", true, "standard", "+61412345678"],
    ["(07) 3123 4567", true, "standard", "+61731234567"],
    ["+61 412 345 678", true, "standard", "+61412345678"],
    ["1300 123 456", true, "standard", "1300123456"],
    ["+44 20 7946 0000", true, "review", "+442079460000"],
    ["0011 44 20 7946 0000", true, "review", "+442079460000"],
    ["0147 123 456", true, "review", "+61147123456"],
  ])("%s", (input, ok, risk, e164) => {
    const r = checkForwardingNumber(input);
    expect(r.ok).toBe(ok);
    if (r.ok) {
      expect(r.risk).toBe(risk);
      expect(r.e164).toBe(e164);
    }
  });
  it.each(["1900 654 321", "abc", "0412", ""])("rejects %s", (input) => expect(checkForwardingNumber(input).ok).toBe(false));
});

describe("greetings", () => {
  it("fills variables from the client's dates and leaves unknowns visible", () => {
    const d = base({ operation: "closed", emergencyContact: "0400 111 222", periods: [closed("a", "2030-12-24", "12:00", "2031-01-05", "08:30")] });
    const vars = greetingVarsFromDraft(d, { businessName: "Acme Dental", holidayName: "the Christmas break" });
    const text = renderTemplate("Thanks for calling {{business_name}}. Closed for {{holiday_name}}, back {{reopen_date}} at {{reopen_time}}.{{emergency_sentence}} {{nope}}", vars);
    expect(text).toBe("Thanks for calling Acme Dental. Closed for the Christmas break, back Sunday 5 January at 8:30 am. For urgent matters, please call 0400 111 222. [nope]");
  });
  it("never produces markup from client input", () => {
    expect(renderTemplate("{{business_name}}", { business_name: "<script>x</script>" })).toBe("<script>x</script>"); // rendered as text by React
  });
});

describe("presets", () => {
  const hours = [0, 1, 2, 3, 4].map((weekday) => ({ weekday, isClosed: false, opens: "08:30", closes: "17:00" })).concat([5, 6].map((weekday) => ({ weekday, isClosed: true, opens: null as unknown as string, closes: null as unknown as string })));
  const id = () => "x";
  it("starts at close of business on the last trading day and ends when the office next opens", () => {
    // 2030: Tue 24 Dec – Thu 2 Jan closed. Mon 23 Dec is the last trading day; Fri 3 Jan the first back.
    const p = shutdownPeriod("2030-12-24", "2031-01-02", hours, [], "", id);
    expect([p.startDate, p.startTime, p.endDate, p.endTime]).toEqual(["2030-12-23", "17:00", "2031-01-03", "08:30"]);
  });
  it("skips weekends and public holidays when finding the reopening day", () => {
    const holidays = [{ id: "h", name: "Holiday", holidayDate: "2031-01-03", regionalNote: null, partDayStart: null, isSubstitute: false }];
    const p = shutdownPeriod("2030-12-24", "2031-01-02", hours, holidays, "", id);
    expect(p.endDate).toBe("2031-01-06"); // Fri is a holiday, then the weekend
  });
  it("part-day holidays start at the published time", () => {
    const p = holidayPeriod({ id: "h", name: "Christmas Eve", holidayDate: "2030-12-24", regionalNote: null, partDayStart: "18:00:00", isSubstitute: false }, id);
    expect([p.startTime, p.endDate, p.endTime]).toEqual(["18:00", "2030-12-25", "00:00"]);
  });
});

describe("checklist", () => {
  it("includes forwarding verification only when forwarding is requested", () => {
    const keys = (d: Draft) => checklistFor(d).filter((i) => i.applicable).map((i) => i.key);
    expect(keys(base({ operation: "closed", callOption: "forward" }))).toContain("forwarding_verified_with_client");
    expect(keys(base({ operation: "closed", callOption: "greeting_voicemail" }))).not.toContain("forwarding_verified_with_client");
    expect(keys(base({ operation: "normal" }))).toEqual(["request_reviewed", "system_identified", "configuration_verified"]);
  });
});

describe("CSV export", () => {
  it("quotes and neutralises formulas", () => {
    expect(toCsv([["a,b", '=HYPERLINK("x")', "+1", "plain"]])).toBe(`"a,b","'=HYPERLINK(""x"")",'+1,plain\r\n`);
  });
});
