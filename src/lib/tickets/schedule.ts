/**
 * Works out which Maxo changes a request needs and when a support ticket should be raised for each.
 * Pure (no database) so it is shared by the scheduled job, the request page and the tests.
 *
 * Periods that touch or overlap form one block. Each block needs:
 *  - "activate" at its first period's start,
 *  - "switch" at the start of each later period in the block (e.g. closed → reduced hours),
 *  - "restore" at the block's end (back to normal operation).
 */

export type TicketPeriod = { kind: "closed" | "reduced_hours"; startsAt: Date; endsAt: Date; label: string | null };
export type TicketType = "activate" | "switch" | "restore";
export type TicketEvent = {
  type: TicketType;
  /** When the change must be live in Maxo. */
  dueAt: Date;
  /** When the ticket is raised. */
  sendAt: Date;
  /** The period this change starts (activate/switch), or the last period of the block (restore). */
  period: TicketPeriod;
  /** Stable identity: the same change at the same time is only ever ticketed once. */
  key: string;
};
export type TicketLeads = { activationLeadHours: number; restoreLeadHours: number };

const HOUR = 3_600_000;

export function ticketEvents(periods: TicketPeriod[], leads: TicketLeads): TicketEvent[] {
  const sorted = [...periods].filter((p) => p.endsAt > p.startsAt).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const events: TicketEvent[] = [];
  const add = (type: TicketType, dueAt: Date, period: TicketPeriod) => {
    const lead = type === "restore" ? leads.restoreLeadHours : leads.activationLeadHours;
    events.push({ type, dueAt, sendAt: new Date(dueAt.getTime() - lead * HOUR), period, key: `${type}:${dueAt.toISOString()}` });
  };
  let blockEnd: Date | null = null;
  let last: TicketPeriod | null = null;
  for (const p of sorted) {
    if (blockEnd && last && p.startsAt <= blockEnd) {
      // Same block. Continuing with the same kind of period needs no change in Maxo.
      if (p.kind !== last.kind) add("switch", p.startsAt, p);
      if (p.endsAt > blockEnd) {
        blockEnd = p.endsAt;
        last = p;
      }
      continue;
    }
    if (blockEnd && last) add("restore", blockEnd, last);
    add("activate", p.startsAt, p);
    blockEnd = p.endsAt;
    last = p;
  }
  if (blockEnd && last) add("restore", blockEnd, last);
  // A switch landing exactly on a restore or activate at the same instant is redundant.
  const seen = new Set<number>();
  return events
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime() || order(a.type) - order(b.type))
    .filter((e) => {
      const t = e.dueAt.getTime();
      if (e.type === "switch" && seen.has(t)) return false;
      seen.add(t);
      return true;
    });
}

function order(t: TicketType) {
  return t === "restore" ? 0 : t === "activate" ? 1 : 2;
}

/** Events whose ticket is due now: the send time has arrived and the change isn't due yet. */
export function dueTicketEvents(events: TicketEvent[], now: Date): TicketEvent[] {
  return events.filter((e) => e.sendAt <= now && e.dueAt > now);
}

export const TICKET_TYPE_LABEL: Record<TicketType | "new" | "amended", string> = {
  new: "Set up",
  amended: "Changed",
  activate: "Activate",
  switch: "Switch",
  restore: "Restore normal",
};
