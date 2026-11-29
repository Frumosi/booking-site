/**
 * Email templates. Each returns a subject, a plain-text body and a simple HTML body.
 * Pure functions: no sending happens here, which keeps them easy to test.
 */
import { formatDuration, formatPrice, formatWhen, zoneLabel } from "./time";
import type { Booking, BusinessConfig } from "./types";

export type EmailContent = { subject: string; text: string; html: string };

type Ctx = { business: BusinessConfig; siteUrl: string };
type B = Pick<
  Booking,
  "reference" | "manageToken" | "serviceName" | "priceCents" | "startAt" | "endAt" | "clientName" | "clientEmail" | "clientPhone" | "notes"
>;

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function manageUrl(b: Pick<Booking, "reference" | "manageToken">, siteUrl: string) {
  return `${siteUrl}/booking/${encodeURIComponent(b.reference)}?token=${encodeURIComponent(b.manageToken)}`;
}

function when(b: B, business: BusinessConfig) {
  return `${formatWhen(b.startAt, business.timeZone)} (${zoneLabel(b.startAt, business.timeZone)})`;
}

function durationOf(b: B) {
  return Math.round((new Date(b.endAt).getTime() - new Date(b.startAt).getTime()) / 60_000);
}

function details(b: B, business: BusinessConfig, withClient = false): [string, string][] {
  const rows: [string, string][] = [
    ["Service", b.serviceName],
    ["When", when(b, business)],
    ["Duration", formatDuration(durationOf(b))],
    ["Price", formatPrice(b.priceCents, business.currency)],
    ["Where", business.address],
    ["Reference", b.reference],
  ];
  if (withClient) {
    rows.push(["Client", b.clientName], ["Email", b.clientEmail]);
    if (b.clientPhone) rows.push(["Phone", b.clientPhone]);
    if (b.notes) rows.push(["Notes", b.notes]);
  }
  return rows;
}

function layout(opts: { business: BusinessConfig; heading: string; intro: string; rows: [string, string][]; button?: { label: string; href: string }; footer: string; tone?: "brand" | "bad" }) {
  const accent = opts.tone === "bad" ? "#b42318" : "#0f766e";
  const rows = opts.rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;color:#64748b;width:110px;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0;color:#0f172a;font-weight:600">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  const button = opts.button
    ? `<p style="margin:24px 0 0"><a href="${escapeHtml(opts.button.href)}" style="display:inline-block;background:${accent};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${escapeHtml(opts.button.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f5f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e7e5e4">
<tr><td style="padding:20px 28px;border-bottom:1px solid #e7e5e4;font-weight:700;color:#0f172a">${escapeHtml(opts.business.name)}</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 8px;font-size:22px;color:${accent}">${escapeHtml(opts.heading)}</h1>
<p style="margin:0 0 20px;color:#334155;line-height:1.5">${escapeHtml(opts.intro)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;font-size:15px">${rows}</table>
${button}
</td></tr>
<tr><td style="padding:18px 28px;border-top:1px solid #e7e5e4;color:#94a3b8;font-size:13px;line-height:1.5">${escapeHtml(opts.footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

function textBody(heading: string, intro: string, rows: [string, string][], extra: string[] = []) {
  return [heading, "", intro, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", ...extra].join("\n").trim() + "\n";
}

const contact = (business: BusinessConfig) => `${business.name} · ${business.address} · ${business.phone}`;

export function clientConfirmationEmail(b: B, { business, siteUrl }: Ctx): EmailContent {
  const url = manageUrl(b, siteUrl);
  const heading = "Your appointment is confirmed";
  const intro = `Hi ${b.clientName}, thanks for booking with ${business.name}. Here are your details. A calendar file is attached.`;
  const rows = details(b, business);
  return {
    subject: `Confirmed: ${b.serviceName} on ${formatWhen(b.startAt, business.timeZone)}`,
    text: textBody(heading, intro, rows, [`View or cancel your booking: ${url}`, "", contact(business)]),
    html: layout({ business, heading, intro, rows, button: { label: "View or cancel booking", href: url }, footer: contact(business) }),
  };
}

export function ownerNewBookingEmail(b: B, { business, siteUrl }: Ctx): EmailContent {
  const heading = "New booking";
  const intro = `${b.clientName} booked ${b.serviceName}.`;
  const rows = details(b, business, true);
  const admin = `${siteUrl}/admin`;
  return {
    subject: `New booking: ${b.clientName}, ${formatWhen(b.startAt, business.timeZone)}`,
    text: textBody(heading, intro, rows, [`Open the admin panel: ${admin}`]),
    html: layout({ business, heading, intro, rows, button: { label: "Open admin panel", href: admin }, footer: "Sent by your booking site." }),
  };
}

export function clientCancelledEmail(b: B, by: "client" | "owner", { business, siteUrl }: Ctx): EmailContent {
  const heading = "Your appointment is cancelled";
  const intro =
    by === "owner"
      ? `Hi ${b.clientName}, unfortunately ${business.name} had to cancel your appointment. We're sorry for the trouble. Please book another time that suits you.`
      : `Hi ${b.clientName}, your appointment has been cancelled as requested.`;
  const rows = details(b, business);
  const book = `${siteUrl}/book`;
  return {
    subject: `Cancelled: ${b.serviceName} on ${formatWhen(b.startAt, business.timeZone)}`,
    text: textBody(heading, intro, rows, [`Book again: ${book}`, "", contact(business)]),
    html: layout({ business, heading, intro, rows, button: { label: "Book another time", href: book }, footer: contact(business), tone: "bad" }),
  };
}

export function ownerCancelledEmail(b: B, { business, siteUrl }: Ctx): EmailContent {
  const heading = "Booking cancelled by client";
  const intro = `${b.clientName} cancelled their ${b.serviceName}. The time is free again.`;
  const rows = details(b, business, true);
  const admin = `${siteUrl}/admin`;
  return {
    subject: `Cancelled: ${b.clientName}, ${formatWhen(b.startAt, business.timeZone)}`,
    text: textBody(heading, intro, rows, [`Open the admin panel: ${admin}`]),
    html: layout({ business, heading, intro, rows, button: { label: "Open admin panel", href: admin }, footer: "Sent by your booking site.", tone: "bad" }),
  };
}

export function clientReminderEmail(b: B, { business, siteUrl }: Ctx): EmailContent {
  const url = manageUrl(b, siteUrl);
  const heading = "See you soon";
  const intro = `Hi ${b.clientName}, this is a reminder of your upcoming appointment at ${business.name}.`;
  const rows = details(b, business);
  return {
    subject: `Reminder: ${b.serviceName} on ${formatWhen(b.startAt, business.timeZone)}`,
    text: textBody(heading, intro, rows, [`Need to cancel? ${url}`, "", contact(business)]),
    html: layout({ business, heading, intro, rows, button: { label: "View or cancel booking", href: url }, footer: contact(business) }),
  };
}
