import { describe, expect, it } from "vitest";
import { dueTicketEvents, ticketEvents, type TicketPeriod } from "@/lib/tickets/schedule";

const at = (s: string) => new Date(s);
const closed = (from: string, to: string, label: string | null = null): TicketPeriod => ({ kind: "closed", startsAt: at(from), endsAt: at(to), label });
const reduced = (from: string, to: string): TicketPeriod => ({ kind: "reduced_hours", startsAt: at(from), endsAt: at(to), label: null });
const leads = { activationLeadHours: 24, restoreLeadHours: 12 };

describe("ticket schedule", () => {
  it("one closure needs an activate and a restore ticket, each raised its lead time ahead", () => {
    const e = ticketEvents([closed("2027-12-24T02:00:00Z", "2028-01-04T22:30:00Z")], leads);
    expect(e.map((x) => x.type)).toEqual(["activate", "restore"]);
    expect(e[0].sendAt.toISOString()).toBe("2027-12-23T02:00:00.000Z");
    expect(e[1].sendAt.toISOString()).toBe("2028-01-04T10:30:00.000Z");
    expect(e[0].key).toBe("activate:2027-12-24T02:00:00.000Z");
  });

  it("closed straight into reduced hours is one block: activate, switch, restore", () => {
    const e = ticketEvents([reduced("2027-12-29T00:00:00Z", "2027-12-31T07:00:00Z"), closed("2027-12-24T02:00:00Z", "2027-12-29T00:00:00Z")], leads);
    expect(e.map((x) => [x.type, x.dueAt.toISOString()])).toEqual([
      ["activate", "2027-12-24T02:00:00.000Z"],
      ["switch", "2027-12-29T00:00:00.000Z"],
      ["restore", "2027-12-31T07:00:00.000Z"],
    ]);
    expect(e[1].period.kind).toBe("reduced_hours");
  });

  it("separate closures each get their own activate and restore", () => {
    const e = ticketEvents([closed("2027-12-24T02:00:00Z", "2027-12-27T22:00:00Z"), closed("2027-12-31T07:00:00Z", "2028-01-01T22:00:00Z")], leads);
    expect(e.map((x) => x.type)).toEqual(["activate", "restore", "activate", "restore"]);
  });

  it("back-to-back periods of the same kind need no switch", () => {
    const e = ticketEvents([closed("2027-12-24T02:00:00Z", "2027-12-26T00:00:00Z"), closed("2027-12-26T00:00:00Z", "2027-12-28T00:00:00Z")], leads);
    expect(e.map((x) => x.type)).toEqual(["activate", "restore"]);
    expect(e[1].dueAt.toISOString()).toBe("2027-12-28T00:00:00.000Z");
  });

  it("a ticket is due from its send time until the change is due, and not after", () => {
    const e = ticketEvents([closed("2027-12-24T02:00:00Z", "2028-01-04T22:30:00Z")], leads);
    expect(dueTicketEvents(e, at("2027-12-23T01:59:00Z"))).toHaveLength(0);
    expect(dueTicketEvents(e, at("2027-12-23T02:00:00Z")).map((x) => x.type)).toEqual(["activate"]);
    // Submitted late (an hour before closing): still raised straight away.
    expect(dueTicketEvents(e, at("2027-12-24T01:00:00Z")).map((x) => x.type)).toEqual(["activate"]);
    expect(dueTicketEvents(e, at("2027-12-24T02:00:00Z"))).toHaveLength(0);
    expect(dueTicketEvents(e, at("2028-01-04T12:00:00Z")).map((x) => x.type)).toEqual(["restore"]);
  });
});
