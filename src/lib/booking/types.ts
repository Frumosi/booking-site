/** Shared types for services, opening hours and bookings. */

/** "HH:MM" in 24-hour time, in the business's time zone. */
export type Clock = string;
/** "YYYY-MM-DD", a calendar day in the business's time zone. */
export type Day = string;

export type Service = {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
};

export type WeeklyHours = Record<0 | 1 | 2 | 3 | 4 | 5 | 6, [Clock, Clock][] | null>;

export type BookingRules = {
  slotStepMinutes: number;
  bufferMinutes: number;
  minNoticeMinutes: number;
  maxDaysAhead: number;
  cancelNoticeMinutes: number;
};

export type BusinessConfig = {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  timeZone: string;
  currency: string;
  hours: WeeklyHours;
  booking: BookingRules;
  services: Service[];
};

export type BookingStatus = "confirmed" | "cancelled" | "completed" | "no_show";

export type Booking = {
  id: string;
  /** Short code shown to clients, e.g. "HL-7K2QF". */
  reference: string;
  /** Secret that lets the client view and cancel their booking without an account. */
  manageToken: string;
  serviceId: string;
  serviceName: string;
  priceCents: number;
  startAt: string; // ISO, UTC
  endAt: string; // ISO, UTC
  /** End of the appointment plus cleanup buffer: the time the chair is blocked until. */
  blockEndAt: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string | null;
  notes: string | null;
  status: BookingStatus;
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: "client" | "owner" | null;
  reminderSentAt: string | null;
};

export type NewBooking = Pick<
  Booking,
  "serviceId" | "serviceName" | "priceCents" | "startAt" | "endAt" | "blockEndAt" | "clientName" | "clientEmail" | "clientPhone" | "notes"
>;

/** A period when nobody can book (holiday, training day, dentist...). */
export type TimeOff = {
  id: string;
  startAt: string;
  endAt: string;
  reason: string;
  createdAt: string;
};

/** A time range in UTC milliseconds. */
export type Interval = { start: number; end: number };
