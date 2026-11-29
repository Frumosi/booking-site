import { beforeEach, describe, expect, it } from "vitest";
import { memoryStore, type Store } from "@/plugins/database";
import type { Email } from "@/plugins/email";
import { createBookingService } from "@/lib/booking/service";
import { zonedToUtc } from "@/lib/booking/time";
import type { BusinessConfig } from "@/lib/booking/types";

const TZ = "America/New_York";
const business: BusinessConfig = {
  name: "Test Studio",
  tagline: "",
  address: "1 Test St",
  phone: "555-0100",
  timeZone: TZ,
  currency: "USD",
  hours: { 0: null, 1: null, 2: [["09:00", "12:00"]], 3: [["09:00", "12:00"]], 4: null, 5: null, 6: null },
  booking: { slotStepMinutes: 30, bufferMinutes: 10, minNoticeMinutes: 60, maxDaysAhead: 30, cancelNoticeMinutes: 240 },
  services: [
    { id: "cut", name: "Haircut", description: "", durationMinutes: 45, priceCents: 4000 },
    { id: "long", name: "Colour", description: "", durationMinutes: 90, priceCents: 9000 },
  ],
};

let store: Store;
let sent: Email[];
let now: Date;
let sendWorks: boolean;

function service(ownerEmail = "owner@example.com") {
  return createBookingService({
    store,
    send: async (e) => {
      sent.push(e);
      return sendWorks ? { sent: true } : { sent: false, reason: "error" };
    },
    now: () => now,
    business,
    siteUrl: "https://book.example.com",
    ownerEmail,
  });
}

const form = (over: Record<string, string> = {}) => ({
  serviceId: "cut",
  day: "2026-12-01",
  clock: "10:00",
  name: "Maya Patel",
  email: "Maya@Example.com ",
  phone: "",
  notes: "",
  ...over,
});

beforeEach(() => {
  store = memoryStore();
  sent = [];
  sendWorks = true;
  now = new Date(zonedToUtc("2026-11-29", "12:00", TZ));
});

describe("booking", () => {
  it("creates a booking and emails the client (with a calendar file) and the owner", async () => {
    const res = await service().book(form());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.booking).toMatchObject({
      clientEmail: "maya@example.com",
      startAt: "2026-12-01T15:00:00.000Z",
      endAt: "2026-12-01T15:45:00.000Z",
      blockEndAt: "2026-12-01T15:55:00.000Z",
      priceCents: 4000,
      clientPhone: null,
    });
    expect(res.clientEmailed && res.ownerEmailed).toBe(true);
    const [client, owner] = sent;
    expect(client.to).toBe("maya@example.com");
    expect(client.subject).toContain("Confirmed: Haircut");
    expect(client.text).toContain(`https://book.example.com/booking/${res.booking.reference}?token=`);
    expect(client.attachments?.[0].filename).toBe(`${res.booking.reference}.ics`);
    expect(owner.to).toBe("owner@example.com");
    expect(owner.replyTo).toBe("maya@example.com");
  });

  it("removes a booked time from availability, including the buffer", async () => {
    const svc = service();
    await svc.book(form({ clock: "10:00" }));
    const clocks = (await svc.slots("cut", "2026-12-01")).map((s) => s.clock);
    // 09:30 + 45 min + 10 min buffer would run into 10:00. 10:30 is inside the booking.
    expect(clocks).toEqual(["09:00", "11:00"]);
  });

  it("refuses a time that was just taken", async () => {
    const svc = service();
    await svc.book(form());
    const res = await svc.book(form({ name: "Someone Else", email: "else@example.com" }));
    expect(res).toMatchObject({ ok: false, slotTaken: true });
  });

  it("refuses times outside opening hours, on closed days or in the past", async () => {
    const svc = service();
    expect(await svc.book(form({ clock: "11:30" }))).toMatchObject({ ok: false, slotTaken: true }); // runs past 12:00
    expect(await svc.book(form({ day: "2026-12-03" }))).toMatchObject({ ok: false }); // Thursday: closed
    expect(await svc.book(form({ day: "2026-11-24" }))).toMatchObject({ ok: false });
  });

  it("refuses time off", async () => {
    await store.timeOff.create({
      startAt: new Date(zonedToUtc("2026-12-01", "00:00", TZ)).toISOString(),
      endAt: new Date(zonedToUtc("2026-12-02", "00:00", TZ)).toISOString(),
      reason: "Holiday",
    });
    expect(await service().slots("cut", "2026-12-01")).toEqual([]);
  });

  it("returns field errors for bad input", async () => {
    const res = await service().book(form({ email: "not-an-email", name: "A" }));
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.fields).toMatchObject({ email: "Enter a valid email address.", name: "Enter your name." });
    expect(sent).toHaveLength(0);
  });

  it("keeps the booking even when email delivery fails", async () => {
    sendWorks = false;
    const res = await service().book(form());
    expect(res).toMatchObject({ ok: true, clientEmailed: false, ownerEmailed: false });
    expect(await store.bookings.list()).toHaveLength(1);
  });

  it("skips the owner email when no OWNER_EMAIL is set", async () => {
    await service("").book(form());
    expect(sent.map((e) => e.to)).toEqual(["maya@example.com"]);
  });
});

describe("cancelling", () => {
  it("lets a client cancel with their secret token and tells both sides", async () => {
    const svc = service();
    const res = await svc.book(form());
    if (!res.ok) throw new Error("booking failed");
    sent = [];
    const { reference, manageToken } = res.booking;

    expect(await svc.cancelByClient(reference, "wrong-token")).toMatchObject({ ok: false });
    expect(await svc.cancelByClient(reference.toLowerCase(), manageToken)).toMatchObject({ ok: true, booking: { status: "cancelled", cancelledBy: "client" } });
    expect(sent.map((e) => [e.to, e.subject.split(":")[0]])).toEqual([
      ["maya@example.com", "Cancelled"],
      ["owner@example.com", "Cancelled"],
    ]);
    // The time is free again.
    expect((await svc.slots("cut", "2026-12-01")).map((s) => s.clock)).toContain("10:00");
  });

  it("stops online cancellation close to the appointment", async () => {
    const svc = service();
    const res = await svc.book(form());
    if (!res.ok) throw new Error("booking failed");
    now = new Date(zonedToUtc("2026-12-01", "07:00", TZ)); // 3 hours before, notice is 4
    const out = await svc.cancelByClient(res.booking.reference, res.booking.manageToken);
    expect(out).toMatchObject({ ok: false });
    if (!out.ok) expect(out.error).toContain("555-0100");
  });

  it("lets the owner cancel and emails the client an apology", async () => {
    const svc = service();
    const res = await svc.book(form());
    if (!res.ok) throw new Error("booking failed");
    sent = [];
    expect(await svc.cancelByOwner(res.booking.id)).toMatchObject({ ok: true, booking: { cancelledBy: "owner" } });
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("had to cancel");
    expect(await svc.cancelByOwner(res.booking.id)).toMatchObject({ ok: false });
  });
});

describe("outcomes and reminders", () => {
  it("marks completed or no-show only after the start time", async () => {
    const svc = service();
    const res = await svc.book(form());
    if (!res.ok) throw new Error("booking failed");
    expect(await svc.setOutcome(res.booking.id, "completed")).toMatchObject({ ok: false });
    now = new Date("2026-12-01T16:00:00Z");
    expect(await svc.setOutcome(res.booking.id, "no_show")).toMatchObject({ ok: true, booking: { status: "no_show" } });
    // A no-show still blocks the slot, so history stays consistent.
    expect(await store.bookings.busy(new Date("2026-12-01"), new Date("2026-12-02"))).toHaveLength(1);
  });

  it("sends each reminder once, for appointments 2 to 36 hours away", async () => {
    const svc = service();
    await svc.book(form({ day: "2026-12-01", clock: "10:00" }));
    await svc.book(form({ day: "2026-12-08", clock: "10:00", email: "later@example.com" }));
    sent = [];
    now = new Date(zonedToUtc("2026-11-30", "09:00", TZ)); // 25 hours before the first
    expect(await svc.sendReminders()).toEqual({ due: 1, sent: 1 });
    expect(sent[0].subject).toContain("Reminder: Haircut");
    expect(await svc.sendReminders()).toEqual({ due: 0, sent: 0 });
  });

  it("retries a reminder next time if the email failed", async () => {
    const svc = service();
    await svc.book(form());
    now = new Date(zonedToUtc("2026-11-30", "09:00", TZ));
    sendWorks = false;
    expect(await svc.sendReminders()).toEqual({ due: 1, sent: 0 });
    sendWorks = true;
    expect(await svc.sendReminders()).toEqual({ due: 1, sent: 1 });
  });
});
