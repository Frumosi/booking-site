import { describe, expect, it } from "vitest";
import { addDays, formatPrice, isClock, isDay, toZoned, weekdayOf, zonedToUtc } from "@/lib/booking/time";

describe("zonedToUtc", () => {
  it("converts New York wall time to UTC in winter and summer", () => {
    expect(new Date(zonedToUtc("2026-12-01", "09:00", "America/New_York")).toISOString()).toBe("2026-12-01T14:00:00.000Z");
    expect(new Date(zonedToUtc("2026-07-01", "09:00", "America/New_York")).toISOString()).toBe("2026-07-01T13:00:00.000Z");
  });

  it("handles zones ahead of UTC and half-hour offsets", () => {
    expect(new Date(zonedToUtc("2026-12-01", "09:00", "Europe/Bucharest")).toISOString()).toBe("2026-12-01T07:00:00.000Z");
    expect(new Date(zonedToUtc("2026-12-01", "09:00", "Asia/Kolkata")).toISOString()).toBe("2026-12-01T03:30:00.000Z");
  });

  it("is correct on both sides of a daylight-saving change", () => {
    // US clocks go back at 02:00 on 1 Nov 2026.
    expect(new Date(zonedToUtc("2026-10-31", "10:00", "America/New_York")).toISOString()).toBe("2026-10-31T14:00:00.000Z");
    expect(new Date(zonedToUtc("2026-11-01", "10:00", "America/New_York")).toISOString()).toBe("2026-11-01T15:00:00.000Z");
  });

  it("round-trips through toZoned", () => {
    const ms = zonedToUtc("2027-03-14", "16:45", "America/New_York"); // the spring-forward day
    expect(toZoned(ms, "America/New_York")).toMatchObject({ day: "2027-03-14", clock: "16:45", weekday: 0 });
  });
});

describe("calendar helpers", () => {
  it("adds days across months and years", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("knows the weekday", () => {
    expect(weekdayOf("2026-11-29")).toBe(0); // a Sunday
    expect(weekdayOf("2026-12-01")).toBe(2);
  });
  it("validates dates and times strictly", () => {
    expect(isDay("2026-02-29")).toBe(false);
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2026-1-5")).toBe(false);
    expect(isClock("09:30")).toBe(true);
    expect(isClock("24:00")).toBe(false);
    expect(isClock("9:30")).toBe(false);
  });
  it("formats prices without needless cents", () => {
    expect(formatPrice(4000, "USD")).toBe("$40");
    expect(formatPrice(4050, "USD")).toBe("$40.50");
  });
});
