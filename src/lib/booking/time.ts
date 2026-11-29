/**
 * Time-zone maths with no libraries, using the built-in Intl API.
 *
 * Opening hours are written in the business's local time ("09:00" in New York),
 * but bookings are stored in UTC. These helpers convert between the two and get
 * daylight-saving changes right.
 */
import type { Clock, Day } from "./types";

const MINUTE = 60_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The wall-clock date and time in a zone at a UTC instant. */
export function toZoned(ms: number, timeZone: string) {
  const p: Record<string, string> = {};
  for (const { type, value } of partsFormatter(timeZone).formatToParts(new Date(ms))) p[type] = value;
  return {
    day: `${p.year}-${p.month}-${p.day}` as Day,
    clock: `${p.hour}:${p.minute}` as Clock,
    weekday: WEEKDAYS.indexOf(p.weekday) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
    seconds: Number(p.second),
  };
}

/** How far ahead of UTC the zone is at an instant, in milliseconds (New York in winter: -5h). */
export function zoneOffset(ms: number, timeZone: string) {
  const z = toZoned(ms, timeZone);
  const [y, mo, d] = z.day.split("-").map(Number);
  const [h, mi] = z.clock.split(":").map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi, z.seconds);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** The UTC instant of a local date and time in a zone. */
export function zonedToUtc(day: Day, clock: Clock, timeZone: string) {
  const [y, mo, d] = day.split("-").map(Number);
  const [h, mi] = clock.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // First pass uses the offset at the guess; the second corrects it when a DST change sits in between.
  const first = guess - zoneOffset(guess, timeZone);
  const second = guess - zoneOffset(first, timeZone);
  return second;
}

export function clockToMinutes(clock: Clock) {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToClock(minutes: number): Clock {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Adds whole calendar days to "YYYY-MM-DD". */
export function addDays(day: Day, n: number): Day {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0 = Sunday, for a calendar day (independent of time zone). */
export function weekdayOf(day: Day) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
}

export function isDay(value: string): value is Day {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isClock(value: string): value is Clock {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export const minutes = (n: number) => n * MINUTE;

// ---------- Display ----------

export function formatDate(iso: string, timeZone: string, style: "long" | "short" = "long") {
  return new Date(iso).toLocaleDateString("en-US", {
    timeZone,
    weekday: style === "long" ? "long" : "short",
    month: style === "long" ? "long" : "short",
    day: "numeric",
    ...(style === "long" && { year: "numeric" }),
  });
}

export function formatTime(iso: string, timeZone: string) {
  return new Date(iso).toLocaleTimeString("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
}

/** "Tuesday, December 2, 2026 at 10:30 AM" */
export function formatWhen(iso: string, timeZone: string) {
  return `${formatDate(iso, timeZone)} at ${formatTime(iso, timeZone)}`;
}

/** Short zone label such as "EST" or "GMT+1". */
export function zoneLabel(iso: string, timeZone: string) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
    .formatToParts(new Date(iso))
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? timeZone;
}

export function formatPrice(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export function formatDuration(mins: number) {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "09:00" -> "9 AM", "13:30" -> "1:30 PM" */
export function formatClock(clock: Clock) {
  const [h, m] = clock.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const hour = h % 12 || 12;
  return m ? `${hour}:${String(m).padStart(2, "0")} ${suffix}` : `${hour} ${suffix}`;
}
