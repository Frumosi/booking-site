"use server";

import { headers } from "next/headers";
import { bookings } from "@/lib/booking";
import { clientIp, isRateLimited } from "@/plugins/api";

export type BookingFormData = {
  serviceId: string;
  day: string;
  clock: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  /** Hidden field real visitors never fill in. Bots usually do. */
  website?: string;
};

export type CreateBookingResult =
  | {
      ok: true;
      reference: string;
      managePath: string;
      icsPath: string;
      serviceName: string;
      startAt: string;
      endAt: string;
      priceCents: number;
      clientEmail: string;
      clientEmailed: boolean;
      /** False when no email service is set up (local development and demo mode). */
      emailEnabled: boolean;
    }
  | { ok: false; error: string; fields?: Record<string, string>; slotTaken?: boolean };

export async function createBooking(data: BookingFormData): Promise<CreateBookingResult> {
  if (data.website) return { ok: false, error: "Something went wrong. Please try again." };
  const ip = clientIp(await headers());
  if (isRateLimited(`book:${ip}`, { limit: 10, windowMs: 10 * 60_000 })) {
    return { ok: false, error: "Too many bookings from your connection. Please wait a few minutes or call us." };
  }
  const res = await bookings.book({ ...data });
  if (!res.ok) return res;
  const b = res.booking;
  const query = `token=${encodeURIComponent(b.manageToken)}`;
  return {
    ok: true,
    reference: b.reference,
    managePath: `/booking/${b.reference}?${query}`,
    icsPath: `/api/bookings/${b.reference}/ics?${query}`,
    serviceName: b.serviceName,
    startAt: b.startAt,
    endAt: b.endAt,
    priceCents: b.priceCents,
    clientEmail: b.clientEmail,
    clientEmailed: res.clientEmailed,
    emailEnabled: Boolean(process.env.RESEND_API_KEY),
  };
}
