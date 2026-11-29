/**
 * SITE SETTINGS. Change the business details, services and opening hours here.
 * Turn a plugin off by setting it to false.
 */
import type { BusinessConfig } from "@/lib/booking/types";

export const business: BusinessConfig = {
  name: "Harbor Lane Studio",
  tagline: "Haircuts, colour and beard care in the heart of town.",
  address: "12 Harbor Lane, Brookside",
  phone: "+1 (555) 014-2290",
  // All opening hours and appointment times are in this time zone (IANA name).
  timeZone: process.env.BUSINESS_TIMEZONE || "America/New_York",
  currency: "USD",

  // Opening hours per weekday (0 = Sunday). null = closed.
  // Two ranges in one day give a lunch break, e.g. [["09:00", "12:00"], ["13:00", "17:00"]].
  hours: {
    0: null,
    1: null,
    2: [["09:00", "17:00"]],
    3: [["09:00", "17:00"]],
    4: [["10:00", "13:00"], ["14:00", "19:00"]],
    5: [["09:00", "18:00"]],
    6: [["09:00", "15:00"]],
  },

  booking: {
    slotStepMinutes: 15, // start times are offered every 15 minutes
    bufferMinutes: 10, // cleanup time kept free after each appointment
    minNoticeMinutes: 120, // can't book less than 2 hours ahead
    maxDaysAhead: 30, // how far ahead clients can book
    cancelNoticeMinutes: 240, // clients can cancel online up to 4 hours before
  },

  services: [
    {
      id: "haircut",
      name: "Classic haircut",
      description: "Consultation, wash, precision cut and style.",
      durationMinutes: 45,
      priceCents: 4000,
    },
    {
      id: "skin-fade",
      name: "Skin fade",
      description: "Clipper fade blended to the skin, finished with a razor line-up.",
      durationMinutes: 60,
      priceCents: 4800,
    },
    {
      id: "beard",
      name: "Beard trim & hot towel",
      description: "Shape, trim and hot-towel finish with beard oil.",
      durationMinutes: 30,
      priceCents: 2500,
    },
    {
      id: "colour",
      name: "Colour refresh",
      description: "Single-process colour or grey blending, including a cut.",
      durationMinutes: 90,
      priceCents: 9500,
    },
  ],
};

export const siteConfig = {
  name: business.name,
  description: `Book an appointment at ${business.name} online in under a minute. ${business.tagline}`,
  // Your live address (no trailing slash). Used by SEO, sitemap and links in emails.
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  // Where new-booking notifications for the owner are emailed.
  ownerEmail: process.env.OWNER_EMAIL ?? "",
  // Shown in the footer.
  repoUrl: "https://github.com/Frumosi/booking-site",

  nav: [
    { label: "Services", href: "/#services" },
    { label: "Admin", href: "/admin" },
  ],

  plugins: {
    analytics: true, // page-view tracking (needs an analytics ID in .env)
    email: true, // booking confirmations for clients and the owner (needs RESEND_API_KEY)
    auth: true, // password-protected /admin area
  },
} as const;

export type SiteConfig = typeof siteConfig;
