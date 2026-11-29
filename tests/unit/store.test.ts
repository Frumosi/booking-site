import { describe, expect, it } from "vitest";
import { memoryStore, SlotTakenError } from "@/plugins/database";
import type { NewBooking } from "@/lib/booking/types";

const base: NewBooking = {
  serviceId: "haircut",
  serviceName: "Haircut",
  priceCents: 4000,
  startAt: "2026-12-01T14:00:00.000Z",
  endAt: "2026-12-01T14:45:00.000Z",
  blockEndAt: "2026-12-01T14:55:00.000Z",
  clientName: "Ana",
  clientEmail: "ana@example.com",
  clientPhone: null,
  notes: null,
};

describe("memory store", () => {
  it("gives each booking a reference and a secret token", async () => {
    const s = memoryStore();
    const b = await s.bookings.create(base);
    expect(b.reference).toMatch(/^HL-[2-9A-Z]{6}$/);
    expect(b.manageToken.length).toBeGreaterThanOrEqual(20);
    expect(b.status).toBe("confirmed");
    expect(await s.bookings.byReference(b.reference)).toMatchObject({ id: b.id });
  });

  it("refuses an overlapping booking, including the cleanup buffer", async () => {
    const s = memoryStore();
    await s.bookings.create(base);
    await expect(
      s.bookings.create({ ...base, startAt: "2026-12-01T14:50:00.000Z", endAt: "2026-12-01T15:30:00.000Z", blockEndAt: "2026-12-01T15:40:00.000Z" }),
    ).rejects.toBeInstanceOf(SlotTakenError);
    // Starting exactly when the buffer ends is fine.
    await expect(
      s.bookings.create({ ...base, startAt: "2026-12-01T14:55:00.000Z", endAt: "2026-12-01T15:40:00.000Z", blockEndAt: "2026-12-01T15:50:00.000Z" }),
    ).resolves.toBeTruthy();
  });

  it("frees the slot when a booking is cancelled, and never re-activates it", async () => {
    const s = memoryStore();
    const b = await s.bookings.create(base);
    await s.bookings.setStatus(b.id, "cancelled", "client");
    expect(await s.bookings.busy(new Date("2026-12-01"), new Date("2026-12-02"))).toEqual([]);
    await expect(s.bookings.create(base)).resolves.toBeTruthy();
    expect((await s.bookings.setStatus(b.id, "confirmed"))?.status).toBe("cancelled");
  });

  it("filters and searches the list", async () => {
    const s = memoryStore();
    await s.bookings.create(base);
    await s.bookings.create({ ...base, clientName: "Bob", clientEmail: "bob@example.com", startAt: "2026-12-02T14:00:00.000Z", endAt: "2026-12-02T14:45:00.000Z", blockEndAt: "2026-12-02T14:55:00.000Z" });
    expect((await s.bookings.list({ search: "BOB" })).map((b) => b.clientName)).toEqual(["Bob"]);
    expect((await s.bookings.list({ from: new Date("2026-12-02") })).length).toBe(1);
    expect((await s.bookings.list({ order: "desc" }))[0].clientName).toBe("Bob");
  });

  it("stores time off and reports overlaps", async () => {
    const s = memoryStore();
    const t = await s.timeOff.create({ startAt: "2026-12-05T00:00:00.000Z", endAt: "2026-12-06T00:00:00.000Z", reason: "Holiday" });
    expect(await s.timeOff.overlapping(new Date("2026-12-05T10:00:00Z"), new Date("2026-12-05T11:00:00Z"))).toHaveLength(1);
    expect(await s.timeOff.overlapping(new Date("2026-12-06T10:00:00Z"), new Date("2026-12-06T11:00:00Z"))).toHaveLength(0);
    expect(await s.timeOff.remove(t.id)).toBe(true);
  });
});
