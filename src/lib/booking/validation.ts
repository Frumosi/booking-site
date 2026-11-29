/** Input rules for the booking form, shared by the server action and tests. */
import { z } from "zod";
import { isClock, isDay } from "./time";

export const bookingSchema = z.object({
  serviceId: z.string().trim().min(1, "Choose a service."),
  day: z.string().refine(isDay, "Choose a date."),
  clock: z.string().refine(isClock, "Choose a time."),
  name: z.string().trim().min(2, "Enter your name.").max(80, "Keep your name under 80 characters."),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address.")),
  phone: z
    .string()
    .trim()
    .max(30, "That phone number is too long.")
    .refine((v) => v === "" || /^[+()\d\s.-]{7,30}$/.test(v), "Enter a valid phone number, or leave it empty.")
    .transform((v) => v || null),
  notes: z
    .string()
    .trim()
    .max(500, "Keep notes under 500 characters.")
    .transform((v) => v || null),
});

export type BookingInput = z.input<typeof bookingSchema>;
export type ValidBooking = z.output<typeof bookingSchema>;

/** Returns the first message per field, for showing next to each input. */
export function fieldErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
