/**
 * Works out which appointment times can be offered. Pure functions: everything
 * they need (opening hours, existing bookings, the current time) is passed in,
 * so they are easy to unit test.
 */
import { addDays, clockToMinutes, minutes, minutesToClock, toZoned, weekdayOf, zonedToUtc } from "./time";
import type { BookingRules, Clock, Day, Interval, Service, WeeklyHours } from "./types";

export type Schedule = { hours: WeeklyHours; booking: BookingRules; timeZone: string };
export type Slot = { startAt: string; endAt: string; clock: Clock };

export function overlaps(a: Interval, b: Interval) {
  return a.start < b.end && b.start < a.end;
}

/** Today's date in the business's time zone. */
export function today(now: Date, s: Schedule): Day {
  return toZoned(now.getTime(), s.timeZone).day;
}

/** The last day clients may book. */
export function lastBookableDay(now: Date, s: Schedule): Day {
  return addDays(today(now, s), s.booking.maxDaysAhead);
}

export function isOpenOn(day: Day, s: Schedule) {
  const ranges = s.hours[weekdayOf(day)];
  return Boolean(ranges && ranges.length);
}

/** Every day from today up to the booking horizon, with whether the business is open. */
export function bookingWindow(now: Date, s: Schedule) {
  const first = today(now, s);
  return Array.from({ length: s.booking.maxDaysAhead + 1 }, (_, i) => {
    const day = addDays(first, i);
    return { day, open: isOpenOn(day, s) };
  });
}

/**
 * Start times on one day for a service, skipping anything that is in the past,
 * too soon, outside opening hours, or overlapping a booking or time off.
 *
 * `busy` holds blocked periods in UTC ms. Bookings should already include their
 * cleanup buffer, and a new slot also keeps its own buffer free after it.
 */
export function slotsForDay(day: Day, service: Pick<Service, "durationMinutes">, busy: Interval[], now: Date, s: Schedule): Slot[] {
  const { slotStepMinutes, bufferMinutes, minNoticeMinutes } = s.booking;
  if (day < today(now, s) || day > lastBookableDay(now, s)) return [];
  const ranges = s.hours[weekdayOf(day)];
  if (!ranges) return [];

  const earliest = now.getTime() + minutes(minNoticeMinutes);
  const slots: Slot[] = [];
  for (const [open, close] of ranges) {
    const openMin = clockToMinutes(open);
    const closeMin = clockToMinutes(close);
    for (let m = openMin; m + service.durationMinutes <= closeMin; m += slotStepMinutes) {
      const clock = minutesToClock(m);
      const start = zonedToUtc(day, clock, s.timeZone);
      // On a spring-forward day some local times don't exist; skip ones that moved.
      if (toZoned(start, s.timeZone).clock !== clock) continue;
      if (start < earliest) continue;
      const end = start + minutes(service.durationMinutes);
      const blocked = { start, end: end + minutes(bufferMinutes) };
      if (busy.some((b) => overlaps(blocked, b))) continue;
      slots.push({ startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), clock });
    }
  }
  return slots;
}

/** The UTC range that covers a whole local day, for loading that day's bookings. */
export function dayBounds(day: Day, s: Schedule) {
  return {
    from: new Date(zonedToUtc(day, "00:00", s.timeZone)),
    to: new Date(zonedToUtc(addDays(day, 1), "00:00", s.timeZone)),
  };
}
