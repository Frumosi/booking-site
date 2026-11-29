/** Builds an .ics calendar file so clients can add the appointment to any calendar app. */
import type { Booking } from "./types";

const stamp = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Escapes text per RFC 5545 (backslash, semicolon, comma, newline). */
export function escapeIcsText(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets must be folded onto continuation lines that start with a space. */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = " " + rest.slice(74);
  }
  out.push(rest);
  return out.join("\r\n");
}

export function buildIcs(
  booking: Pick<Booking, "reference" | "serviceName" | "startAt" | "endAt" | "status" | "createdAt">,
  opts: { businessName: string; address: string; manageUrl: string; host: string; now?: Date },
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${escapeIcsText(opts.businessName)}//Booking//EN`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${booking.reference}@${opts.host}`,
    `DTSTAMP:${stamp((opts.now ?? new Date()).toISOString())}`,
    `DTSTART:${stamp(booking.startAt)}`,
    `DTEND:${stamp(booking.endAt)}`,
    `SUMMARY:${escapeIcsText(`${booking.serviceName} at ${opts.businessName}`)}`,
    `LOCATION:${escapeIcsText(opts.address)}`,
    `DESCRIPTION:${escapeIcsText(`Booking ${booking.reference}. View or cancel: ${opts.manageUrl}`)}`,
    `URL:${opts.manageUrl}`,
    `STATUS:${booking.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    "DESCRIPTION:Appointment reminder",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
