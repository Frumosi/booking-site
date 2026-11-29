import { bookings } from "@/lib/booking";
import { isAuthorizedCron } from "@/lib/booking/cron-auth";
import { fail, ok } from "@/plugins/api";

/**
 * Sends reminder emails for appointments in the next 2 to 36 hours.
 * Vercel Cron calls this once a day (see vercel.json) with "Authorization: Bearer <CRON_SECRET>".
 */
async function run(req: Request) {
  if (!isAuthorizedCron(req.headers.get("authorization"), process.env.CRON_SECRET, process.env.NODE_ENV === "production")) {
    return fail("Unauthorized", 401);
  }
  const result = await bookings.sendReminders();
  return ok({ ...result, ranAt: new Date().toISOString() });
}

export const GET = run;
export const POST = run;
