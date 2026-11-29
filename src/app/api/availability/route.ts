import { fail, ok, rateLimit } from "@/plugins/api";
import { bookings } from "@/lib/booking";
import { isDay } from "@/lib/booking/time";

/** GET /api/availability?service=haircut&day=2026-12-01 -> free start times for that day. */
export async function GET(req: Request) {
  const limited = rateLimit(req, { limit: 60, windowMs: 60_000 });
  if (limited) return limited;
  const { searchParams } = new URL(req.url);
  const service = searchParams.get("service") ?? "";
  const day = searchParams.get("day") ?? "";
  if (!bookings.findService(service)) return fail("Unknown service.", 404);
  if (!isDay(day)) return fail("day must be YYYY-MM-DD.");
  const slots = await bookings.slots(service, day);
  return ok({ service, day, timeZone: bookings.schedule.timeZone, slots }, 200);
}
