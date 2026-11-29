/** Numbers for the admin dashboard, computed from a list of bookings. */
import { addDays, toZoned } from "./time";
import type { Booking, Day } from "./types";

export function dashboardStats(all: Booking[], now: Date, timeZone: string) {
  const today = toZoned(now.getTime(), timeZone).day;
  const weekEnd = addDays(today, 7);
  const monthAgo = addDays(today, -30);
  const dayOf = (b: Booking) => toZoned(new Date(b.startAt).getTime(), timeZone).day;
  const active = (b: Booking) => b.status !== "cancelled";

  const todays = all.filter((b) => active(b) && dayOf(b) === today);
  const nextWeek = all.filter((b) => active(b) && dayOf(b) >= today && dayOf(b) < weekEnd);
  const last30 = all.filter((b) => dayOf(b) >= monthAgo && dayOf(b) < today);
  const done30 = last30.filter((b) => b.status === "completed");
  const resolved30 = last30.filter((b) => b.status !== "confirmed");
  const cancelled30 = resolved30.filter((b) => b.status === "cancelled" || b.status === "no_show");

  return {
    today: todays.length,
    todayRevenueCents: todays.reduce((s, b) => s + b.priceCents, 0),
    nextWeek: nextWeek.length,
    nextWeekRevenueCents: nextWeek.reduce((s, b) => s + b.priceCents, 0),
    revenue30Cents: done30.reduce((s, b) => s + b.priceCents, 0),
    completed30: done30.length,
    cancellationRate30: resolved30.length ? cancelled30.length / resolved30.length : null,
  };
}

/** Groups bookings by local day, keeping their order. */
export function groupByDay(list: Booking[], timeZone: string) {
  const groups = new Map<Day, Booking[]>();
  for (const b of list) {
    const day = toZoned(new Date(b.startAt).getTime(), timeZone).day;
    groups.set(day, [...(groups.get(day) ?? []), b]);
  }
  return [...groups.entries()].map(([day, items]) => ({ day, items }));
}
