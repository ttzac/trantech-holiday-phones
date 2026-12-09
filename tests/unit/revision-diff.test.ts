import { describe, expect, it } from "vitest";
import type { Period } from "@/lib/portal/schema";
import { emptyDraft } from "@/lib/portal/schema";
import { diffRevisions } from "@/lib/staff/revision-diff";
import { closureSpan, requiredByDate, requiredByState } from "@/lib/staff/closure";

const closed = (id: string, startDate: string, endDate: string, holidayId: string | null = null): Period => ({ id, kind: "closed", label: "", holidayId, startDate, startTime: "00:00", endDate, endTime: "00:00", dailyOpen: "", dailyClose: "" });
const rev = (periods: Period[], extra: Partial<ReturnType<typeof emptyDraft>> = {}, greetingText: string | null = "Hello") => ({ draft: { ...emptyDraft(), operation: "closed" as const, periods, ...extra }, greetingText });

describe("diffRevisions", () => {
  it("reports no changes for identical revisions", () => {
    const a = rev([closed("a", "2026-12-24", "2026-12-28")]);
    const d = diffRevisions(a, a);
    expect(d.hasChanges).toBe(false);
    expect(d.periods[0]!.type).toBe("unchanged");
  });

  it("detects added, removed and changed arrangements", () => {
    const d = diffRevisions(rev([closed("a", "2026-12-24", "2026-12-28"), closed("b", "2027-01-01", "2027-01-02")]), rev([closed("a", "2026-12-24", "2026-12-30"), closed("c", "2027-02-01", "2027-02-02")]));
    const byType = Object.fromEntries(d.periods.map((p) => [(p.after ?? p.before).id, p]));
    expect(byType.a!.type).toBe("changed");
    expect(byType.a!.fields).toEqual(["endDate"]);
    expect(byType.b!.type).toBe("removed");
    expect(byType.c!.type).toBe("added");
    expect(d.hasChanges).toBe(true);
  });

  it("matches a re-created holiday by holiday id", () => {
    const h = "00000000-0000-4000-8000-000000000001";
    const d = diffRevisions(rev([closed("a", "2026-12-25", "2026-12-26", h)]), rev([closed("z", "2026-12-25", "2026-12-27", h)]));
    expect(d.periods).toHaveLength(1);
    expect(d.periods[0]!.type).toBe("changed");
  });

  it("detects call option, forwarding and greeting changes", () => {
    const d = diffRevisions(rev([], { callOption: "greeting_voicemail" }), rev([], { callOption: "forward", forwardNumber: "0400 000 000" }, "New greeting"));
    expect(d.callOption.changed).toBe(true);
    expect(d.forwardNumber.changed).toBe(true);
    expect(d.greeting.changed).toBe(true);
    expect(d.notes.changed).toBe(false);
  });
});

describe("closure helpers", () => {
  const tz = "Australia/Sydney";
  it("computes first and last closed day", () => {
    const s = new Date("2026-12-23T13:00:00Z"); // 24 Dec 00:00 Sydney
    const e = new Date("2026-12-28T13:00:00Z"); // 29 Dec 00:00 Sydney
    expect(closureSpan(s, e, tz)).toEqual({ first: "2026-12-24", last: "2026-12-28" });
    expect(closureSpan(null, e, tz)).toBeNull();
  });
  it("subtracts the lead days for required by", () => {
    expect(requiredByDate(new Date("2026-12-23T13:00:00Z"), 3, tz)).toBe("2026-12-21");
    expect(requiredByDate(null, 3, tz)).toBeNull();
  });
  it("flags overdue and due soon only when dates say so", () => {
    const now = new Date("2026-12-20T00:00:00Z");
    const end = new Date("2027-01-05T00:00:00Z");
    expect(requiredByState("2026-12-10", "awaiting_review", end, tz, now)).toBe("overdue");
    expect(requiredByState("2026-12-22", "ready_to_configure", end, tz, now)).toBe("soon");
    expect(requiredByState("2027-01-01", "ready_to_configure", end, tz, now)).toBeNull();
    expect(requiredByState("2026-12-10", "completed", end, tz, now)).toBeNull();
    expect(requiredByState("2026-12-10", "awaiting_review", new Date("2026-12-15T00:00:00Z"), tz, now)).toBeNull();
  });
});
