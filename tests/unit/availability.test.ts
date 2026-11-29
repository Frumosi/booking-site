import { describe, expect, it } from "vitest";
import { bookingWindow, slotsForDay, type Schedule } from "@/lib/booking/availability";
import { zonedToUtc } from "@/lib/booking/time";

const TZ = "America/New_York";
const schedule: Schedule = {
  timeZone: TZ,
  hours: { 0: null, 1: null, 2: [["09:00", "12:00"]], 3: [["09:00", "11:00"], ["13:00", "15:00"]], 4: null, 5: null, 6: null },
  booking: { slotStepMinutes: 30, bufferMinutes: 0, minNoticeMinutes: 120, maxDaysAhead: 14, cancelNoticeMinutes: 240 },
};
const at = (day: string, clock: string) => zonedToUtc(day, clock, TZ);
const NOW = new Date(at("2026-11-29", "12:00")); // Sunday noon
const hour = { durationMinutes: 60 };
const clocks = (slots: { clock: string }[]) => slots.map((s) => s.clock);

describe("slotsForDay", () => {
  it("offers every start time that fits before closing", () => {
    expect(clocks(slotsForDay("2026-12-01", hour, [], NOW, schedule))).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("respects a lunch break: nothing runs across it", () => {
    expect(clocks(slotsForDay("2026-12-02", hour, [], NOW, schedule))).toEqual(["09:00", "09:30", "10:00", "13:00", "13:30", "14:00"]);
  });

  it("returns nothing on closed days, past days and beyond the horizon", () => {
    expect(slotsForDay("2026-12-03", hour, [], NOW, schedule)).toEqual([]);
    expect(slotsForDay("2026-11-24", hour, [], NOW, schedule)).toEqual([]);
    expect(slotsForDay("2026-12-15", hour, [], NOW, schedule)).toEqual([]); // 16 days ahead
  });

  it("skips times inside the minimum notice period", () => {
    const now = new Date(at("2026-12-01", "08:15"));
    expect(clocks(slotsForDay("2026-12-01", hour, [], now, schedule))).toEqual(["10:30", "11:00"]);
  });

  it("skips times that overlap an existing booking", () => {
    const busy = [{ start: at("2026-12-01", "10:00"), end: at("2026-12-01", "11:00") }];
    expect(clocks(slotsForDay("2026-12-01", hour, busy, NOW, schedule))).toEqual(["09:00", "11:00"]);
  });

  it("keeps the cleanup buffer free after a new appointment", () => {
    const withBuffer = { ...schedule, booking: { ...schedule.booking, bufferMinutes: 15 } };
    const busy = [{ start: at("2026-12-01", "11:00"), end: at("2026-12-01", "12:00") }];
    // 09:30-10:30 + 15 min buffer ends 10:45, fine; 10:00-11:00 + buffer would run into 11:00.
    expect(clocks(slotsForDay("2026-12-01", hour, busy, NOW, withBuffer))).toEqual(["09:00", "09:30"]);
  });

  it("returns UTC instants for each slot", () => {
    const [first] = slotsForDay("2026-12-01", hour, [], NOW, schedule);
    expect(first).toEqual({ clock: "09:00", startAt: "2026-12-01T14:00:00.000Z", endAt: "2026-12-01T15:00:00.000Z" });
  });
});

describe("bookingWindow", () => {
  it("lists today through the horizon with open days marked", () => {
    const days = bookingWindow(NOW, schedule);
    expect(days).toHaveLength(15);
    expect(days[0]).toEqual({ day: "2026-11-29", open: false });
    expect(days.filter((d) => d.open).map((d) => d.day)).toEqual(["2026-12-01", "2026-12-02", "2026-12-08", "2026-12-09"]);
  });
});
