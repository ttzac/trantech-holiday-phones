/**
 * Timezone helpers built on Intl (no dependencies). Business schedules are entered as local
 * calendar dates and wall-clock times in the client's IANA timezone, and converted to instants
 * here so daylight-saving differences between states are handled correctly.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;

export const AU_TIMEZONES = [
  { value: "Australia/Brisbane", label: "Queensland (Brisbane)" },
  { value: "Australia/Sydney", label: "New South Wales (Sydney)" },
  { value: "Australia/Canberra", label: "ACT (Canberra)" },
  { value: "Australia/Melbourne", label: "Victoria (Melbourne)" },
  { value: "Australia/Hobart", label: "Tasmania (Hobart)" },
  { value: "Australia/Adelaide", label: "South Australia (Adelaide)" },
  { value: "Australia/Darwin", label: "Northern Territory (Darwin)" },
  { value: "Australia/Perth", label: "Western Australia (Perth)" },
  { value: "Australia/Broken_Hill", label: "Broken Hill" },
  { value: "Australia/Lord_Howe", label: "Lord Howe Island" },
] as const;

export const JURISDICTION_TIMEZONE: Record<string, string> = {
  QLD: "Australia/Brisbane",
  NSW: "Australia/Sydney",
  ACT: "Australia/Canberra",
  VIC: "Australia/Melbourne",
  TAS: "Australia/Hobart",
  SA: "Australia/Adelaide",
  NT: "Australia/Darwin",
  WA: "Australia/Perth",
};

export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isValidTime(value: string): boolean {
  return TIME_RE.test(value);
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function offsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** Converts a local wall-clock date + time in `timeZone` to a UTC instant. "24:00" means the following midnight. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  if (!isValidDate(date) || !isValidTime(time)) throw new Error(`Invalid local date/time ${date} ${time}`);
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time === "24:00" ? [24, 0] : time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let guess = wall;
  for (let i = 0; i < 4; i++) {
    const next = wall - offsetMs(guess, timeZone);
    if (next === guess) break;
    guess = next;
  }
  return new Date(guess);
}

/** The local calendar date (YYYY-MM-DD) of an instant in `timeZone`. */
export function localDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function weekdayIndex(date: string): number {
  // 0 = Monday … 6 = Sunday
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export function formatDate(date: string, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const d = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "UTC",
    weekday: opts.weekday === false ? undefined : "long",
    day: "numeric",
    month: "long",
    year: opts.year === false ? undefined : "numeric",
  }).format(d);
}

export function formatShortDate(date: string): string {
  return new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(",", "");
}

export function formatTime(time: string): string {
  if (time === "24:00" || time === "23:59:59" || time === "23:59") return "midnight";
  const [h, m] = time.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (h === 12 && m === 0) return "midday";
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function timezoneAbbreviation(timeZone: string, at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat("en-AU", { timeZone, timeZoneName: "short" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone;
}

export function timezoneLabel(timeZone: string): string {
  const known = AU_TIMEZONES.find((t) => t.value === timeZone);
  return known ? known.label : timeZone.replace("Australia/", "").replace("_", " ");
}

export function formatInstant(instant: Date | string, timeZone: string, withTime = true): string {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  return new Intl.DateTimeFormat("en-AU", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: withTime ? "numeric" : undefined,
    minute: withTime ? "2-digit" : undefined,
  }).format(d);
}

export function todayIn(timeZone: string): string {
  return localDate(new Date(), timeZone);
}
