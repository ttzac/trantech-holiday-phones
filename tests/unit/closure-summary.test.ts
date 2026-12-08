import { describe, expect, it } from "vitest";
import { closureSummary } from "@/lib/portal/closure-summary";
import type { Period } from "@/lib/portal/schema";

const tz = "Australia/Sydney";
const closed = (id: string, startDate: string, startTime: string, endDate: string, endTime: string, holidayId: string | null = null): Period => ({ id, kind: "closed", label: "", holidayId, startDate, startTime, endDate, endTime, dailyOpen: "", dailyClose: "" });
const reduced = (id: string, startDate: string, endDate: string, dailyOpen = "09:00", dailyClose = "13:00"): Period => ({ id, kind: "reduced_hours", label: "", holidayId: null, startDate, startTime: "", endDate, endTime: "", dailyOpen, dailyClose });

describe("closureSummary", () => {
  it("is empty when nothing is affected", () => {
    expect(closureSummary([], tz)).toEqual([]);
    expect(closureSummary([closed("x", "", "", "", "")], tz)).toEqual([]);
  });

  it("describes one shutdown and when phones are back to normal", () => {
    expect(closureSummary([closed("s", "2026-12-24", "00:00", "2027-01-05", "00:00")], tz)).toEqual([
      { kind: "closed", text: "Closed Thu 24 Dec – Mon 4 Jan", detail: "Phones back to normal from Tue 5 Jan" },
    ]);
  });

  it("describes a single closed day", () => {
    expect(closureSummary([closed("c", "2026-12-25", "00:00", "2026-12-26", "00:00")], tz)).toEqual([
      { kind: "closed", text: "Closed Fri 25 Dec", detail: "Phones back to normal from Sat 26 Dec" },
    ]);
  });

  it("keeps separate blocks separate, in order", () => {
    const lines = closureSummary([closed("b", "2027-01-01", "00:00", "2027-01-02", "00:00"), closed("a", "2026-12-25", "00:00", "2026-12-27", "00:00")], tz);
    expect(lines.map((l) => l.text)).toEqual(["Closed Fri 25 Dec – Sat 26 Dec", "Closed Fri 1 Jan"]);
    expect(lines[0].detail).toBe("Phones back to normal from Sun 27 Dec");
  });

  it("merges back-to-back periods into one block", () => {
    const lines = closureSummary([closed("a", "2026-12-24", "00:00", "2026-12-29", "00:00"), closed("b", "2026-12-29", "00:00", "2027-01-05", "00:00")], tz);
    expect(lines).toEqual([{ kind: "closed", text: "Closed Thu 24 Dec – Mon 4 Jan", detail: "Phones back to normal from Tue 5 Jan" }]);
  });

  it("merges a public holiday with an adjoining shutdown", () => {
    const christmas = closed("h", "2026-12-25", "00:00", "2026-12-26", "00:00", "00000000-0000-4000-8000-000000000002");
    const shutdown = closed("s", "2026-12-26", "00:00", "2027-01-04", "00:00");
    expect(closureSummary([shutdown, christmas], tz).map((l) => l.text)).toEqual(["Closed Fri 25 Dec – Sun 3 Jan"]);
  });

  it("does not join closures with phones back to normal in between", () => {
    const lines = closureSummary([closed("a", "2026-12-23", "17:00", "2026-12-24", "08:30"), closed("b", "2026-12-25", "00:00", "2026-12-26", "00:00")], tz);
    expect(lines.map((l) => l.text)).toEqual(["Closed from 5 pm Wed 23 Dec until 8:30 am Thu 24 Dec", "Closed Fri 25 Dec"]);
  });

  it("mentions a partial first day plainly", () => {
    expect(closureSummary([closed("s", "2026-12-23", "17:00", "2027-01-05", "00:00")], tz)).toEqual([
      { kind: "closed", text: "Closed from 5 pm Wed 23 Dec – Mon 4 Jan", detail: "Phones back to normal from Tue 5 Jan" },
    ]);
    expect(closureSummary([closed("e", "2026-12-24", "12:00", "2026-12-25", "00:00")], tz)[0].text).toBe("Closed from midday Thu 24 Dec");
  });

  it("mentions a partial last day plainly", () => {
    expect(closureSummary([closed("s", "2026-12-24", "00:00", "2027-01-05", "08:30")], tz)).toEqual([
      { kind: "closed", text: "Closed from Thu 24 Dec until 8:30 am Tue 5 Jan", detail: "Phones back to normal from 8:30 am Tue 5 Jan" },
    ]);
  });

  it("describes different hours with the opening times", () => {
    expect(closureSummary([reduced("r", "2026-12-28", "2026-12-30")], tz)).toEqual([{ kind: "hours", text: "Different hours Mon 28 Dec – Wed 30 Dec", detail: "Open 9 am – 1 pm" }]);
  });

  it("splits different hours when the times change and orders everything by date", () => {
    const lines = closureSummary([reduced("r2", "2026-12-31", "2026-12-31", "10:00", "14:00"), reduced("r1", "2026-12-28", "2026-12-30"), closed("c", "2026-12-25", "00:00", "2026-12-28", "00:00")], tz);
    expect(lines.map((l) => [l.kind, l.text, l.detail])).toEqual([
      ["closed", "Closed Fri 25 Dec – Sun 27 Dec", "Then different hours from Mon 28 Dec"],
      ["hours", "Different hours Mon 28 Dec – Wed 30 Dec", "Open 9 am – 1 pm"],
      ["hours", "Different hours Thu 31 Dec", "Open 10 am – 2 pm"],
    ]);
  });

  it("never says 12 am or midnight", () => {
    const lines = closureSummary([closed("a", "2026-12-24", "00:00", "2026-12-29", "00:00"), closed("b", "2026-12-30", "17:00", "2027-01-02", "00:00"), reduced("r", "2027-01-04", "2027-01-08")], tz);
    expect(JSON.stringify(lines)).not.toMatch(/12 am|midnight/i);
  });
});
