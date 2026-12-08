import { formatDate, formatTime } from "./time";
import { nextOpening, type HolidayOption, type TradingDay } from "./portal/presets";
import type { Draft } from "./portal/schema";

export type GreetingVars = {
  business_name: string;
  holiday_name: string;
  closed_from: string;
  reopen_date: string;
  reopen_time: string;
  forward_number: string;
  emergency_sentence: string;
};

export const GREETING_VARIABLES: { key: keyof GreetingVars; label: string }[] = [
  { key: "business_name", label: "Business name" },
  { key: "holiday_name", label: "Holiday name" },
  { key: "closed_from", label: "First closed day" },
  { key: "reopen_date", label: "Reopening date" },
  { key: "reopen_time", label: "Reopening time" },
  { key: "forward_number", label: "Forwarding number" },
  { key: "emergency_sentence", label: "Emergency contact sentence" },
];

/** Plain-text substitution only. Output is always rendered as text, never HTML. */
export function renderTemplate(body: string, vars: Partial<GreetingVars>): string {
  return body
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, key: string) => {
      const v = (vars as Record<string, string | undefined>)[key];
      return v === undefined || v === "" ? (key === "emergency_sentence" ? "" : `[${key.replace(/_/g, " ")}]`) : v;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Derives template variables from the client's chosen dates. */
export function greetingVarsFromDraft(draft: Draft, ctx: { businessName: string; holidayName: string; tradingHours?: TradingDay[]; holidays?: HolidayOption[] }): GreetingVars {
  const periods = [...draft.periods].filter((p) => p.startDate && p.endDate).sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const closed = periods.filter((p) => p.kind === "closed");
  const first = closed[0] ?? periods[0];
  const last = closed[closed.length - 1] ?? periods[periods.length - 1];
  const emergency = draft.emergencyContact.trim();
  // A closure that ends at the start of a day means "back when we next open", never "at 12 am".
  const reopen = last?.kind === "closed" && last.endDate && last.endTime === "00:00" ? nextOpening(last.endDate, ctx.tradingHours ?? [], ctx.holidays ?? []) : null;
  return {
    business_name: ctx.businessName,
    holiday_name: (first?.label || ctx.holidayName || "the holiday period").trim(),
    closed_from: first?.startDate ? formatDate(first.startDate, { year: false }) : "",
    reopen_date: reopen ? formatDate(reopen.date, { year: false }) : last?.endDate ? formatDate(last.endDate, { year: false }) : "",
    reopen_time: reopen ? formatTime(reopen.time) : last?.kind === "closed" && last.endTime ? formatTime(last.endTime) : "",
    forward_number: draft.forwardNumber.trim(),
    emergency_sentence: emergency ? ` For urgent matters, please call ${emergency}.` : "",
  };
}
