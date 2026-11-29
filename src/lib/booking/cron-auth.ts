/**
 * Checks the secret that Vercel Cron sends with each run:
 *   Authorization: Bearer <CRON_SECRET>
 */
import { timingSafeEqual } from "node:crypto";

export function isAuthorizedCron(header: string | null, secret: string | undefined, isProduction: boolean): boolean {
  const trimmed = secret?.trim(); // pasted secrets often pick up a stray newline
  if (!trimmed) return !isProduction; // allow local testing without a secret, never in production
  if (!header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7).trim());
  const expected = Buffer.from(trimmed);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
