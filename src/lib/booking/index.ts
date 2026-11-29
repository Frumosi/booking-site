/** The app's booking service, wired to the real database, email and clock. */
import { db } from "@/plugins/database";
import { sendEmail } from "@/plugins/email";
import { business, siteConfig } from "@/site.config";
import { createBookingService } from "./service";

export const bookings = createBookingService({
  store: db,
  send: sendEmail,
  now: () => new Date(),
  business,
  siteUrl: siteConfig.url.replace(/\/$/, ""),
  ownerEmail: siteConfig.ownerEmail,
});
