/** Sample bookings for demo mode, so the admin panel and screenshots have realistic data. */
import { business } from "@/site.config";
import { addDays, clockToMinutes, minutes, minutesToClock, toZoned, weekdayOf, zonedToUtc } from "./time";
import type { Booking, TimeOff } from "./types";

const CLIENTS = [
  ["Maya Patel", "maya.patel@example.com", "+1 555 010 2231"],
  ["James Okafor", "james.okafor@example.com", null],
  ["Sofia Rossi", "sofia.rossi@example.com", "+1 555 010 8812"],
  ["Liam Chen", "liam.chen@example.com", "+1 555 010 4410"],
  ["Ava Johnson", "ava.j@example.com", null],
  ["Noah Kim", "noah.kim@example.com", "+1 555 010 7790"],
  ["Elena Garcia", "elena.garcia@example.com", null],
  ["Daniel Novak", "d.novak@example.com", "+1 555 010 3321"],
  ["Grace Mensah", "grace.mensah@example.com", null],
  ["Oliver Brown", "oliver.brown@example.com", "+1 555 010 6654"],
  ["Hana Suzuki", "hana.suzuki@example.com", null],
  ["Lucas Silva", "lucas.silva@example.com", "+1 555 010 9087"],
] as const;

const NOTES = [null, null, null, "First visit, please keep it short on the sides.", "Running 5 minutes late is possible.", null, "Allergic to some hair dyes, will bring a list."];

/** Small deterministic random generator, so demo data looks the same on every restart. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function seedDemoData(mem: { bookings: Booking[]; timeOff: TimeOff[] }, now: Date) {
  const tz = business.timeZone;
  const rand = rng(42);
  const today = toZoned(now.getTime(), tz).day;
  const buffer = minutes(business.booking.bufferMinutes);
  let n = 0;

  for (let offset = -21; offset <= 12; offset++) {
    const day = addDays(today, offset);
    const ranges = business.hours[weekdayOf(day)];
    if (!ranges) continue;
    for (const [open, close] of ranges) {
      let cursor = clockToMinutes(open);
      const end = clockToMinutes(close);
      while (cursor < end) {
        cursor += [0, 0, 15, 30, 60, 90][Math.floor(rand() * 6)];
        // Fewer bookings further ahead, like a real diary.
        const fill = offset < 0 ? 0.75 : offset < 4 ? 0.6 : 0.35;
        const service = business.services[Math.floor(rand() * business.services.length)];
        if (cursor + service.durationMinutes > end) break;
        if (rand() > fill) {
          cursor += 30;
          continue;
        }
        const start = zonedToUtc(day, minutesToClock(cursor), tz);
        const finish = start + minutes(service.durationMinutes);
        const [clientName, clientEmail, clientPhone] = CLIENTS[n % CLIENTS.length];
        const past = finish < now.getTime();
        const roll = rand();
        const status: Booking["status"] = past
          ? roll < 0.08
            ? "no_show"
            : roll < 0.16
              ? "cancelled"
              : "completed"
          : roll < 0.07
            ? "cancelled"
            : "confirmed";
        const created = new Date(start - minutes(60 * 24 * (2 + Math.floor(rand() * 10))));
        n++;
        mem.bookings.push({
          id: crypto.randomUUID(),
          reference: `HL-DEMO${String(n).padStart(2, "0")}`,
          manageToken: `demo-token-${n}`,
          serviceId: service.id,
          serviceName: service.name,
          priceCents: service.priceCents,
          startAt: new Date(start).toISOString(),
          endAt: new Date(finish).toISOString(),
          blockEndAt: new Date(finish + buffer).toISOString(),
          clientName,
          clientEmail,
          clientPhone,
          notes: NOTES[Math.floor(rand() * NOTES.length)],
          status,
          createdAt: (created < now ? created : now).toISOString(),
          cancelledAt: status === "cancelled" ? new Date(start - minutes(60 * 20)).toISOString() : null,
          cancelledBy: status === "cancelled" ? (rand() < 0.7 ? "client" : "owner") : null,
          reminderSentAt: past && status !== "cancelled" ? new Date(start - minutes(60 * 20)).toISOString() : null,
        });
        // Next start on the quarter hour, like a real diary.
        cursor = Math.ceil((cursor + service.durationMinutes + business.booking.bufferMinutes) / 15) * 15;
      }
    }
  }

  // One upcoming day off, so the time-off feature shows in the admin panel.
  let off = addDays(today, 8);
  while (!business.hours[weekdayOf(off)]) off = addDays(off, 1);
  const start = zonedToUtc(off, "00:00", tz);
  const finish = zonedToUtc(addDays(off, 1), "00:00", tz);
  mem.bookings = mem.bookings.filter(
    (b) => !(new Date(b.startAt).getTime() < finish && new Date(b.blockEndAt).getTime() > start),
  );
  mem.timeOff.push({
    id: crypto.randomUUID(),
    startAt: new Date(start).toISOString(),
    endAt: new Date(finish).toISOString(),
    reason: "Staff training day",
    createdAt: now.toISOString(),
  });
}
