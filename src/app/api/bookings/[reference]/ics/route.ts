import { bookings } from "@/lib/booking";
import { fail } from "@/plugins/api";

/** GET /api/bookings/HL-XXXXXX/ics?token=... -> calendar file for the client's appointment. */
export async function GET(req: Request, { params }: RouteContext<"/api/bookings/[reference]/ics">) {
  const { reference } = await params;
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const b = await bookings.findForClient(reference, token);
  if (!b) return fail("Booking not found.", 404);
  const ics = bookings.icsFor(b);
  return new Response(ics.content, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${ics.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
