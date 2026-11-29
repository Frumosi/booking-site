/**
 * The booking rules in one place: what can be booked, creating and cancelling
 * bookings, and which emails go out. Dependencies (database, email sender, clock)
 * are passed in, so tests can run every scenario without a network or database.
 */
import type { Store } from "@/plugins/database";
import { SlotTakenError } from "@/plugins/database";
import type { Email, SendResult } from "@/plugins/email";
import { dayBounds, slotsForDay, type Slot } from "./availability";
import {
  clientCancelledEmail,
  clientConfirmationEmail,
  clientReminderEmail,
  manageUrl,
  ownerCancelledEmail,
  ownerNewBookingEmail,
  type EmailContent,
} from "./emails";
import { buildIcs } from "./ics";
import { normaliseReference, safeEqual } from "./reference";
import { isDay, minutes } from "./time";
import type { Booking, BookingStatus, BusinessConfig, Day, Service } from "./types";
import { bookingSchema, fieldErrors } from "./validation";

export type Deps = {
  store: Store;
  send: (email: Email) => Promise<SendResult>;
  now: () => Date;
  business: BusinessConfig;
  siteUrl: string;
  ownerEmail: string;
};

export type BookResult =
  | { ok: true; booking: Booking; clientEmailed: boolean; ownerEmailed: boolean }
  | { ok: false; error: string; fields?: Record<string, string>; slotTaken?: boolean };

export type ActionResult = { ok: true; booking: Booking } | { ok: false; error: string };

export function createBookingService(deps: Deps) {
  const { store, business } = deps;
  const schedule = { hours: business.hours, booking: business.booking, timeZone: business.timeZone };
  const ctx = { business, siteUrl: deps.siteUrl };

  const findService = (id: string): Service | undefined => business.services.find((s) => s.id === id);

  function icsFor(b: Booking) {
    let host = "localhost";
    try {
      host = new URL(deps.siteUrl).host;
    } catch {}
    return {
      filename: `${b.reference}.ics`,
      contentType: "text/calendar; charset=utf-8; method=PUBLISH",
      content: buildIcs(b, {
        businessName: business.name,
        address: business.address,
        manageUrl: manageUrl(b, deps.siteUrl),
        host,
        now: deps.now(),
      }),
    };
  }

  async function deliver(to: string, content: EmailContent, extra: Partial<Email> = {}) {
    if (!to) return false;
    const res = await deps.send({ to, ...content, ...extra });
    return res.sent;
  }

  async function slots(serviceId: string, day: Day): Promise<Slot[]> {
    const service = findService(serviceId);
    if (!service || !isDay(day)) return [];
    const { from, to } = dayBounds(day, schedule);
    // Widen the window so a booking from the evening before (plus buffer) still counts.
    const wideFrom = new Date(from.getTime() - minutes(24 * 60));
    const [booked, off] = await Promise.all([store.bookings.busy(wideFrom, to), store.timeOff.overlapping(wideFrom, to)]);
    return slotsForDay(day, service, [...booked, ...off], deps.now(), schedule);
  }

  async function book(input: Record<string, unknown>): Promise<BookResult> {
    const parsed = bookingSchema.safeParse(input);
    if (!parsed.success) {
      const fields = fieldErrors(parsed.error);
      return { ok: false, error: Object.values(fields)[0] ?? "Please check the form.", fields };
    }
    const v = parsed.data;
    const service = findService(v.serviceId);
    if (!service) return { ok: false, error: "That service isn't available.", fields: { serviceId: "Choose a service." } };

    const slot = (await slots(service.id, v.day)).find((s) => s.clock === v.clock);
    if (!slot) return { ok: false, error: "Sorry, that time is no longer available. Please pick another.", slotTaken: true };

    let booking: Booking;
    try {
      booking = await store.bookings.create({
        serviceId: service.id,
        serviceName: service.name,
        priceCents: service.priceCents,
        startAt: slot.startAt,
        endAt: slot.endAt,
        blockEndAt: new Date(new Date(slot.endAt).getTime() + minutes(business.booking.bufferMinutes)).toISOString(),
        clientName: v.name,
        clientEmail: v.email,
        clientPhone: v.phone,
        notes: v.notes,
      });
    } catch (err) {
      if (err instanceof SlotTakenError) {
        return { ok: false, error: "Sorry, someone booked that time a moment ago. Please pick another.", slotTaken: true };
      }
      throw err;
    }

    // Emails never block a booking: if sending fails, the booking still stands.
    const [clientEmailed, ownerEmailed] = await Promise.all([
      deliver(booking.clientEmail, clientConfirmationEmail(booking, ctx), { attachments: [icsFor(booking)] }),
      deliver(deps.ownerEmail, ownerNewBookingEmail(booking, ctx), { replyTo: booking.clientEmail }),
    ]);
    return { ok: true, booking, clientEmailed, ownerEmailed };
  }

  /** Finds a booking for a client, only when the secret token from their email matches. */
  async function findForClient(reference: string, token: string) {
    const b = await store.bookings.byReference(normaliseReference(reference));
    if (!b || !token || !safeEqual(token, b.manageToken)) return null;
    return b;
  }

  function canClientCancel(b: Booking) {
    if (b.status !== "confirmed") return false;
    return new Date(b.startAt).getTime() - deps.now().getTime() >= minutes(business.booking.cancelNoticeMinutes);
  }

  async function cancelByClient(reference: string, token: string): Promise<ActionResult> {
    const b = await findForClient(reference, token);
    if (!b) return { ok: false, error: "We couldn't find that booking." };
    if (b.status === "cancelled") return { ok: false, error: "This booking is already cancelled." };
    if (!canClientCancel(b)) {
      return { ok: false, error: `It's too close to your appointment to cancel online. Please call us on ${business.phone}.` };
    }
    const updated = await store.bookings.setStatus(b.id, "cancelled", "client");
    if (!updated || updated.status !== "cancelled") return { ok: false, error: "This booking can't be cancelled." };
    await Promise.all([
      deliver(updated.clientEmail, clientCancelledEmail(updated, "client", ctx)),
      deliver(deps.ownerEmail, ownerCancelledEmail(updated, ctx)),
    ]);
    return { ok: true, booking: updated };
  }

  async function cancelByOwner(id: string): Promise<ActionResult> {
    const b = await store.bookings.get(id);
    if (!b) return { ok: false, error: "Booking not found." };
    if (b.status === "cancelled") return { ok: false, error: "Already cancelled." };
    const updated = await store.bookings.setStatus(id, "cancelled", "owner");
    if (!updated) return { ok: false, error: "Booking not found." };
    // Only tell the client when the appointment was still ahead of them.
    if (new Date(updated.startAt) > deps.now()) await deliver(updated.clientEmail, clientCancelledEmail(updated, "owner", ctx));
    return { ok: true, booking: updated };
  }

  async function setOutcome(id: string, status: Exclude<BookingStatus, "cancelled">): Promise<ActionResult> {
    const b = await store.bookings.get(id);
    if (!b) return { ok: false, error: "Booking not found." };
    if (b.status === "cancelled") return { ok: false, error: "A cancelled booking can't be changed." };
    if (status !== "confirmed" && new Date(b.startAt) > deps.now()) {
      return { ok: false, error: "You can mark an appointment only once it has started." };
    }
    const updated = await store.bookings.setStatus(id, status);
    return updated ? { ok: true, booking: updated } : { ok: false, error: "Booking not found." };
  }

  /** Emails a reminder for appointments 2 to 36 hours away. Run once a day. */
  async function sendReminders() {
    const now = deps.now().getTime();
    const due = await store.bookings.needingReminder(new Date(now + minutes(120)), new Date(now + minutes(36 * 60)));
    let sent = 0;
    for (const b of due) {
      if (await deliver(b.clientEmail, clientReminderEmail(b, ctx))) {
        await store.bookings.markReminded(b.id, deps.now());
        sent++;
      }
    }
    return { due: due.length, sent };
  }

  return { schedule, findService, slots, book, findForClient, canClientCancel, cancelByClient, cancelByOwner, setOutcome, sendReminders, icsFor };
}

export type BookingService = ReturnType<typeof createBookingService>;
