/**
 * Runs the Postgres store against a real database. Skipped unless TEST_DATABASE_URL is set.
 * CI starts a Postgres service container for it (see .github/workflows/ci.yml).
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/booking_test npm run test:db
 */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBookingService } from "@/lib/booking/service";
import { zonedToUtc } from "@/lib/booking/time";
import type { NewBooking } from "@/lib/booking/types";
import { postgresStore, SlotTakenError, type Store } from "@/plugins/database";
import { business } from "@/site.config";

const url = process.env.TEST_DATABASE_URL;

const base: NewBooking = {
  serviceId: "haircut",
  serviceName: "Classic haircut",
  priceCents: 4000,
  startAt: "2030-01-08T14:00:00.000Z",
  endAt: "2030-01-08T14:45:00.000Z",
  blockEndAt: "2030-01-08T14:55:00.000Z",
  clientName: "Ana Test",
  clientEmail: "ana@example.com",
  clientPhone: null,
  notes: null,
};
const at = (start: string, mins = 45, buffer = 10) => {
  const s = new Date(start).getTime();
  return { startAt: start, endAt: new Date(s + mins * 60_000).toISOString(), blockEndAt: new Date(s + (mins + buffer) * 60_000).toISOString() };
};

describe.skipIf(!url)("Postgres store", () => {
  let store: Store;
  let admin: postgres.Sql;

  beforeAll(async () => {
    admin = postgres(url!, { onnotice: () => {} });
    await admin`drop table if exists bookings, time_off`;
    store = postgresStore(url!);
  });

  afterAll(async () => {
    await admin.end();
    await (globalThis as unknown as { __bookingSql?: postgres.Sql }).__bookingSql?.end();
  });

  it("creates the tables on first use and round-trips a booking", async () => {
    const b = await store.bookings.create(base);
    expect(b).toMatchObject({ ...base, status: "confirmed", cancelledAt: null });
    expect(b.reference).toMatch(/^HL-/);
    expect(await store.bookings.byReference(b.reference)).toEqual(b);
    expect(await store.bookings.get("not-a-uuid")).toBeNull();
  });

  it("the exclusion constraint refuses overlapping bookings", async () => {
    await expect(store.bookings.create({ ...base, ...at("2030-01-08T14:30:00.000Z") })).rejects.toBeInstanceOf(SlotTakenError);
    // Inside the 10 minute cleanup buffer of the first booking:
    await expect(store.bookings.create({ ...base, ...at("2030-01-08T14:50:00.000Z") })).rejects.toBeInstanceOf(SlotTakenError);
    // Starting exactly when the buffer ends is fine.
    await expect(store.bookings.create({ ...base, ...at("2030-01-08T14:55:00.000Z") })).resolves.toBeTruthy();
  });

  it("only one of many simultaneous requests for the same slot wins", async () => {
    const slot = at("2030-01-09T15:00:00.000Z");
    const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => store.bookings.create({ ...base, ...slot, clientName: `Racer ${i}` })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected.every((r) => r.reason instanceof SlotTakenError)).toBe(true);
  });

  it("cancelling frees the slot and a cancelled booking stays cancelled", async () => {
    const slot = at("2030-01-10T15:00:00.000Z");
    const b = await store.bookings.create({ ...base, ...slot });
    const cancelled = await store.bookings.setStatus(b.id, "cancelled", "client");
    expect(cancelled).toMatchObject({ status: "cancelled", cancelledBy: "client" });
    expect(cancelled?.cancelledAt).toBeTruthy();
    await expect(store.bookings.create({ ...base, ...slot })).resolves.toBeTruthy();
    expect((await store.bookings.setStatus(b.id, "confirmed"))?.status).toBe("cancelled");
  });

  it("lists, searches and reports busy periods", async () => {
    const from = new Date("2030-01-08T00:00:00Z");
    const to = new Date("2030-01-09T00:00:00Z");
    expect(await store.bookings.busy(from, to)).toHaveLength(2);
    expect((await store.bookings.list({ from, to })).map((b) => b.startAt)).toEqual(["2030-01-08T14:00:00.000Z", "2030-01-08T14:55:00.000Z"]);
    expect(await store.bookings.list({ search: "racer" })).toHaveLength(1);
    expect(await store.bookings.list({ search: "100%_" })).toHaveLength(0); // wildcards are escaped
    expect(await store.bookings.list({ statuses: ["cancelled"] })).toHaveLength(1);
  });

  it("tracks reminders", async () => {
    const from = new Date("2030-01-09T00:00:00Z");
    const due = await store.bookings.needingReminder(from, new Date("2030-01-10T00:00:00Z"));
    expect(due).toHaveLength(1);
    await store.bookings.markReminded(due[0].id);
    expect(await store.bookings.needingReminder(from, new Date("2030-01-10T00:00:00Z"))).toHaveLength(0);
  });

  it("stores time off", async () => {
    const t = await store.timeOff.create({ startAt: "2030-02-01T05:00:00.000Z", endAt: "2030-02-02T05:00:00.000Z", reason: "Holiday" });
    expect(await store.timeOff.overlapping(new Date("2030-02-01T15:00:00Z"), new Date("2030-02-01T16:00:00Z"))).toHaveLength(1);
    expect((await store.timeOff.list({ from: new Date("2030-01-01") })).map((x) => x.reason)).toEqual(["Holiday"]);
    expect(await store.timeOff.remove(t.id)).toBe(true);
  });

  it("works end to end with the booking service", async () => {
    const tz = business.timeZone;
    const svc = createBookingService({
      store,
      send: async () => ({ sent: true }),
      now: () => new Date(zonedToUtc("2030-01-13", "12:00", tz)), // a Sunday
      business: { ...business, timeZone: tz },
      siteUrl: "https://example.com",
      ownerEmail: "owner@example.com",
    });
    const before = (await svc.slots("haircut", "2030-01-15")).map((s) => s.clock);
    expect(before[0]).toBe("09:00");
    const res = await svc.book({ serviceId: "haircut", day: "2030-01-15", clock: "09:00", name: "Pg User", email: "pg@example.com", phone: "", notes: "" });
    expect(res.ok).toBe(true);
    const after = (await svc.slots("haircut", "2030-01-15")).map((s) => s.clock);
    expect(after).not.toContain("09:00");
    expect(after).not.toContain("09:45"); // 09:00 + 45 min + 10 min buffer
    expect(after[0]).toBe("10:00");
  });
});
