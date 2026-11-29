/**
 * Email plugin: sends emails through Resend (resend.com, free tier).
 *
 * Set in .env:
 *   RESEND_API_KEY=re_xxx
 *   EMAIL_FROM="My Business <bookings@yourdomain.com>"   (a domain you verified in Resend)
 *
 * Without RESEND_API_KEY, emails are printed to the server log instead,
 * so the site still works while you build it.
 */
import { siteConfig } from "@/site.config";

export type Attachment = { filename: string; content: string; contentType?: string };
export type Email = { to: string; subject: string; text: string; html?: string; replyTo?: string; attachments?: Attachment[] };
export type SendResult = { sent: true } | { sent: false; reason: "disabled" | "not-configured" | "no-recipient" | "error" };

export async function sendEmail({ to, subject, text, html, replyTo, attachments }: Email): Promise<SendResult> {
  if (!siteConfig.plugins.email) return { sent: false, reason: "disabled" };
  if (!to) return { sent: false, reason: "no-recipient" };
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email plugin] (not sent, no RESEND_API_KEY)\nTo: ${to}\nSubject: ${subject}\n\n${text}`);
    return { sent: false, reason: "not-configured" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || `${siteConfig.name} <onboarding@resend.dev>`,
        to: [to],
        subject,
        text,
        ...(html && { html }),
        ...(replyTo && { reply_to: replyTo }),
        ...(attachments?.length && {
          attachments: attachments.map((a) => ({
            filename: a.filename,
            content: Buffer.from(a.content).toString("base64"),
            ...(a.contentType && { content_type: a.contentType }),
          })),
        }),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[email plugin] Resend error", res.status, await res.text());
      return { sent: false, reason: "error" };
    }
    return { sent: true };
  } catch (err) {
    console.error("[email plugin] Resend request failed", err);
    return { sent: false, reason: "error" };
  }
}
