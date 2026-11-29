"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { bookings } from "@/lib/booking";
import { addDays, isClock, isDay, zonedToUtc } from "@/lib/booking/time";
import { isLoggedIn } from "@/plugins/auth";
import { db } from "@/plugins/database";
import { business } from "@/site.config";

export type FormState = { error?: string; success?: string };

export async function cancelAsOwner(formData: FormData) {
  if (!(await isLoggedIn())) return;
  await bookings.cancelByOwner(String(formData.get("id") ?? ""));
  refresh();
}

const outcome = z.enum(["completed", "no_show", "confirmed"]);

export async function setOutcome(formData: FormData) {
  if (!(await isLoggedIn())) return;
  const status = outcome.safeParse(formData.get("status"));
  if (!status.success) return;
  await bookings.setOutcome(String(formData.get("id") ?? ""), status.data);
  refresh();
}

const timeOffSchema = z
  .object({
    startDay: z.string().refine(isDay, "Choose a start date."),
    endDay: z.string().refine((v) => v === "" || isDay(v), "Choose a valid end date."),
    startTime: z.string().refine((v) => v === "" || isClock(v), "Enter a valid start time."),
    endTime: z.string().refine((v) => v === "" || isClock(v), "Enter a valid end time."),
    reason: z.string().trim().max(80, "Keep the reason under 80 characters."),
  })
  .transform((v) => ({ ...v, endDay: v.endDay || v.startDay }));

export async function addTimeOff(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await isLoggedIn())) return { error: "Your session expired. Please log in again." };
  const parsed = timeOffSchema.safeParse(
    Object.fromEntries(["startDay", "endDay", "startTime", "endTime", "reason"].map((k) => [k, String(formData.get(k) ?? "")])),
  );
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const tz = business.timeZone;
  // No times = whole days, from midnight on the first day to midnight after the last.
  const start = zonedToUtc(v.startDay, v.startTime || "00:00", tz);
  const end = v.endTime ? zonedToUtc(v.endDay, v.endTime, tz) : zonedToUtc(addDays(v.endDay, 1), "00:00", tz);
  if (end <= start) return { error: "The end must be after the start." };
  if (end - start > 90 * 24 * 3600_000) return { error: "Time off can be at most 90 days at once." };

  await db.timeOff.create({ startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), reason: v.reason || "Closed" });
  const clashes = (await db.bookings.list({ from: new Date(start), to: new Date(end), statuses: ["confirmed"] })).length;
  refresh();
  return {
    success:
      clashes > 0
        ? `Time off added. ${clashes} existing booking${clashes === 1 ? " falls" : "s fall"} in this period. Cancel ${clashes === 1 ? "it" : "them"} below if needed; clients are emailed automatically.`
        : "Time off added. Clients can't book during it.",
  };
}

export async function removeTimeOff(formData: FormData) {
  if (!(await isLoggedIn())) return;
  await db.timeOff.remove(String(formData.get("id") ?? ""));
  refresh();
}
