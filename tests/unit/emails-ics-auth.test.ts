import { describe, expect, it } from "vitest";
import { isAuthorizedCron } from "@/lib/booking/cron-auth";
import { clientConfirmationEmail, escapeHtml, manageUrl, ownerNewBookingEmail } from "@/lib/booking/emails";
import { buildIcs, escapeIcsText } from "@/lib/booking/ics";
import { dashboardStats } from "@/lib/booking/stats";
import type { Booking } from "@/lib/booking/types";
import { createSessionToken, verifySessionToken } from "@/plugins/auth/session";
import { business } from "@/site.config";

const booking: Booking = {
  id: "1",
  reference: "HL-ABC234",
  manageToken: "tok_123",
  serviceId: "haircut",
  serviceName: "Classic haircut",
  priceCents: 4000,
  startAt: "2026-12-01T15:00:00.000Z",
  endAt: "2026-12-01T15:45:00.000Z",
  blockEndAt: "2026-12-01T15:55:00.000Z",
  clientName: "<script>alert(1)</script>",
  clientEmail: "maya@example.com",
  clientPhone: "+1 555 0100",
  notes: "Short, please",
  status: "confirmed",
  createdAt: "2026-11-29T12:00:00.000Z",
  cancelledAt: null,
  cancelledBy: null,
  reminderSentAt: null,
};
const ctx = { business: { ...business, timeZone: "America/New_York" }, siteUrl: "https://book.example.com" };

describe("emails", () => {
  it("shows the appointment in the business's time zone", () => {
    const e = clientConfirmationEmail(booking, ctx);
    expect(e.subject).toBe("Confirmed: Classic haircut on Tuesday, December 1, 2026 at 10:00 AM");
    expect(e.text).toContain("When: Tuesday, December 1, 2026 at 10:00 AM (EST)");
    expect(e.text).toContain("Price: $40");
  });

  it("escapes client-supplied text in the HTML version", () => {
    const e = ownerNewBookingEmail(booking, ctx);
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
    expect(escapeHtml(`"a"&'b'`)).toBe("&quot;a&quot;&amp;&#39;b&#39;");
  });

  it("includes client contact details only for the owner", () => {
    expect(ownerNewBookingEmail(booking, ctx).text).toContain("Phone: +1 555 0100");
    expect(clientConfirmationEmail(booking, ctx).text).not.toContain("Phone:");
  });

  it("builds an encoded manage link", () => {
    expect(manageUrl({ reference: "HL-AB", manageToken: "a+b/c" }, "https://x.com")).toBe("https://x.com/booking/HL-AB?token=a%2Bb%2Fc");
  });
});

describe("calendar file", () => {
  const ics = buildIcs(booking, {
    businessName: "Harbor Lane Studio",
    address: "12 Harbor Lane, Brookside",
    manageUrl: "https://book.example.com/booking/HL-ABC234?token=tok_123",
    host: "book.example.com",
    now: new Date("2026-11-29T12:00:00Z"),
  });

  it("has the right times in UTC and CRLF line endings", () => {
    expect(ics).toContain("DTSTART:20261201T150000Z\r\n");
    expect(ics).toContain("DTEND:20261201T154500Z\r\n");
    expect(ics).toContain("UID:HL-ABC234@book.example.com");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
  });

  it("escapes commas and folds long lines", () => {
    expect(ics).toContain("LOCATION:12 Harbor Lane\\, Brookside");
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
    expect(escapeIcsText("a;b\nc")).toBe("a\;b\\nc");
  });
});

describe("dashboard stats", () => {
  it("counts today, the next 7 days and the last 30 days", () => {
    const now = new Date("2026-12-01T13:00:00Z"); // 08:00 in New York
    const b = (startAt: string, status: Booking["status"], priceCents = 4000) => ({ ...booking, startAt, status, priceCents });
    const s = dashboardStats(
      [
        b("2026-12-01T15:00:00Z", "confirmed"),
        b("2026-12-01T17:00:00Z", "cancelled"),
        b("2026-12-04T15:00:00Z", "confirmed", 9500),
        b("2026-11-25T15:00:00Z", "completed", 5000),
        b("2026-11-26T15:00:00Z", "no_show"),
        b("2026-11-27T15:00:00Z", "cancelled"),
        b("2026-11-28T15:00:00Z", "completed", 2500),
      ],
      now,
      "America/New_York",
    );
    expect(s).toMatchObject({ today: 1, todayRevenueCents: 4000, nextWeek: 2, nextWeekRevenueCents: 13500, completed30: 2, revenue30Cents: 7500 });
    expect(s.cancellationRate30).toBe(0.5);
  });
});

describe("admin session", () => {
  it("accepts its own token and rejects a tampered one", async () => {
    process.env.AUTH_SECRET = "unit-test-secret-at-least-32-chars!";
    const token = await createSessionToken();
    expect(await verifySessionToken(token)).toBe(true);
    expect(await verifySessionToken(token.slice(0, -2) + "xx")).toBe(false);
    expect(await verifySessionToken(undefined)).toBe(false);
  });
});

describe("isAuthorizedCron", () => {
  it("requires the exact bearer secret", () => {
    expect(isAuthorizedCron("Bearer s3cret-value", "s3cret-value", true)).toBe(true);
    expect(isAuthorizedCron("Bearer wrong", "s3cret-value", true)).toBe(false);
    expect(isAuthorizedCron(null, "s3cret-value", true)).toBe(false);
  });
  it("refuses everything in production when no secret is configured", () => {
    expect(isAuthorizedCron("Bearer anything", undefined, true)).toBe(false);
    expect(isAuthorizedCron(null, undefined, false)).toBe(true);
  });
});
