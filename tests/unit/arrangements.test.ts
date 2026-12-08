import { describe, expect, it } from "vitest";
import {
  arrangementErrors,
  arrangementTitle,
  calendarMonths,
  dayStates,
  deriveOperation,
  describeArrangement,
  holidayState,
  timeOptions,
  upsertArrangement,
} from "@/lib/portal/arrangements";
import { describePeriod, holidayPeriod, type HolidayOption } from "@/lib/portal/presets";
import type { Period } from "@/lib/portal/schema";

const tz = "Australia/Brisbane";
const closed = (id: string, startDate: string, startTime: string, endDate: string, endTime: string, holidayId: string | null = null): Period => ({ id, kind: "closed", label: "", holidayId, startDate, startTime, endDate, endTime, dailyOpen: "", dailyClose: "" });
const reduced = (id: string, startDate: string, endDate: string): Period => ({ id, kind: "reduced_hours", label: "", holidayId: null, startDate, startTime: "", endDate, endTime: "", dailyOpen: "09:00", dailyClose: "13:00" });
const holiday = (id: string, name: string, holidayDate: string, partDayStart: string | null = null): HolidayOption => ({ id, name, holidayDate, regionalNote: null, partDayStart, isSubstitute: false });
let n = 0;
const newId = () => `new-${++n}`;

const christmasEve = holiday("00000000-0000-4000-8000-000000000001", "Christmas Eve", "2030-12-24", "18:00:00");
const christmas = holiday("00000000-0000-4000-8000-000000000002", "Christmas Day", "2030-12-25");
const newYear = holiday("00000000-0000-4000-8000-000000000003", "New Year's Day", "2031-01-01");
const shutdown = closed("s", "2030-12-24", "12:00", "2031-01-06", "08:00");

describe("deriveOperation", () => {
  it("works the operating mode out from what was added", () => {
    expect(deriveOperation([], "")).toBeNull();
    expect(deriveOperation([], "Open mornings only")).toBe("custom");
    expect(deriveOperation([shutdown], "")).toBe("closed");
    expect(deriveOperation([reduced("r", "2030-12-29", "2030-12-31")], "")).toBe("reduced");
    expect(deriveOperation([shutdown, reduced("r", "2031-01-07", "2031-01-08")], "")).toBe("custom");
  });
});

describe("describeArrangement", () => {
  it("shows a whole public holiday as closed all day, never as midnight", () => {
    const d = describeArrangement(holidayPeriod(christmas, newId));
    expect(d).toEqual({ when: "Wed 25 Dec", detail: "Closed all day" });
    expect(JSON.stringify(d)).not.toMatch(/12 am|midnight/i);
  });
  it("shows a part-day holiday as closing for the rest of the day", () => {
    expect(describeArrangement(holidayPeriod(christmasEve, newId))).toEqual({ when: "Tue 24 Dec", detail: "Closes at 6 pm for the rest of the day" });
  });
  it("gives a shutdown's closing and reopening moments", () => {
    expect(describeArrangement(shutdown)).toEqual({ when: "Tue 24 Dec – Mon 6 Jan", detail: "Closes Tue 24 Dec at midday, reopens Mon 6 Jan at 8 am" });
  });
  it("names arrangements without asking the client", () => {
    expect(arrangementTitle(shutdown)).toBe("Holiday shutdown");
    expect(arrangementTitle(reduced("r", "2030-12-29", "2030-12-31"))).toBe("Different opening hours");
    expect(arrangementTitle(closed("c", "2030-12-25", "00:00", "2030-12-26", "00:00", christmas.id), [christmas])).toBe("Christmas Day");
  });
  it("staff briefs say closed all day too", () => {
    expect(describePeriod(closed("c", "2030-12-25", "00:00", "2030-12-27", "00:00"), tz)).toBe("Closed all day from Wed 25 Dec to Thu 26 Dec");
  });
});

describe("public holidays", () => {
  it("marks a holiday inside a shutdown as covered, not as something to add", () => {
    expect(holidayState(christmas, [shutdown], tz).status).toBe("covered");
    expect(holidayState(christmasEve, [shutdown], tz).status).toBe("covered");
    expect(holidayState(christmas, [], tz).status).toBe("open");
    const own = holidayPeriod(christmas, newId);
    expect(holidayState(christmas, [own], tz)).toEqual({ status: "selected", period: own });
  });
  it("is not covered by a shutdown that ends before the holiday does", () => {
    expect(holidayState(newYear, [closed("s", "2030-12-24", "12:00", "2031-01-01", "12:00")], tz).status).toBe("open");
  });
  it("folds holidays a new shutdown covers into it, and leaves the rest alone", () => {
    const xmas = holidayPeriod(christmas, newId);
    const later = holidayPeriod(holiday("00000000-0000-4000-8000-000000000004", "Australia Day", "2031-01-27"), newId);
    const { periods, absorbed } = upsertArrangement([later, xmas], shutdown, tz);
    expect(absorbed.map((p) => p.id)).toEqual([xmas.id]);
    expect(periods.map((p) => p.id)).toEqual([shutdown.id, later.id]);
  });
  it("editing an arrangement replaces it in place", () => {
    const { periods } = upsertArrangement([shutdown], { ...shutdown, endDate: "2031-01-07" }, tz);
    expect(periods).toHaveLength(1);
    expect(periods[0].endDate).toBe("2031-01-07");
  });
});

describe("arrangementErrors", () => {
  const ctx = { timezone: tz, today: "2030-12-01" };
  it("catches reopening before closing, beside the right field", () => {
    expect(arrangementErrors(closed("x", "2030-12-24", "12:00", "2030-12-24", "08:00"), ctx)).toEqual({ endTime: "You reopen before you close. Choose a later time." });
    expect(arrangementErrors(closed("x", "2030-12-24", "12:00", "2030-12-20", "08:00"), ctx).endDate).toMatch(/reopen before you close/);
  });
  it("accepts a complete shutdown", () => {
    expect(arrangementErrors(shutdown, ctx)).toEqual({});
  });
  it("needs opening hours that make sense", () => {
    expect(arrangementErrors({ ...reduced("r", "2030-12-29", "2030-12-31"), dailyOpen: "13:00", dailyClose: "09:00" }, ctx)).toEqual({ dailyClose: "Closing time must be after opening time." });
  });
});

describe("timeOptions", () => {
  it("offers business hours without midnight, and keeps an existing odd time", () => {
    const opts = timeOptions();
    expect(opts[0]).toEqual({ value: "05:00", label: "5 am" });
    expect(opts.some((o) => o.value === "00:00")).toBe(false);
    expect(opts.find((o) => o.value === "12:00")?.label).toBe("12 pm (midday)");
    expect(timeOptions("00:00")[0]).toEqual({ value: "00:00", label: "Midnight (start of the day)" });
    expect(timeOptions("16:40").some((o) => o.value === "16:40")).toBe(true);
  });
});

describe("calendar", () => {
  it("colours each day by what happens on it", () => {
    const s = dayStates([shutdown, reduced("r", "2031-01-07", "2031-01-08")], tz);
    expect(s.get("2030-12-24")).toBe("closes");
    expect(s.get("2030-12-25")).toBe("closed");
    expect(s.get("2031-01-05")).toBe("closed");
    expect(s.get("2031-01-06")).toBe("reopens");
    expect(s.get("2031-01-07")).toBe("reduced");
    expect(s.has("2030-12-23")).toBe(false);
  });
  it("lays months out Monday first", () => {
    const [dec, jan] = calendarMonths(["2030-12-24", "2031-01-06"]);
    expect(dec.label).toBe("December 2030");
    expect(dec.cells.slice(0, 7)).toEqual([null, null, null, null, null, null, "2030-12-01"]); // 1 Dec 2030 is a Sunday
    expect(jan.cells.filter(Boolean)).toHaveLength(31);
  });
});
