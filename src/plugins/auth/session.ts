/**
 * Auth plugin: a simple, secure admin login.
 *
 * Set in .env:
 *   ADMIN_PASSWORD=choose-a-long-password
 *   AUTH_SECRET=any-long-random-text   (run: openssl rand -base64 32)
 *
 * After login the browser gets a signed cookie that lasts 7 days.
 * This file uses only Web Crypto, so it works in pages, API routes and proxy.ts.
 */
export const SESSION_COOKIE = "kit_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

const enc = new TextEncoder();

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET must be set (16+ characters).");
  return s;
}

async function hmac(data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Buffer.from(sig).toString("base64url");
}

/** Compares two strings in constant time so attackers can't guess by timing. */
function safeEqual(a: string, b: string) {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < Math.max(ab.length, bb.length); i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

export function checkPassword(input: string) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  return safeEqual(input, expected);
}

/** Returns a cookie value like "<expiry>.<signature>". */
export async function createSessionToken() {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  const payload = `admin.${expires}`;
  return `${payload}.${await hmac(payload)}`;
}

export async function verifySessionToken(token: string | undefined) {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [user, expires, sig] = parts;
  if (Number(expires) < Date.now() / 1000) return false;
  try {
    return safeEqual(sig, await hmac(`${user}.${expires}`));
  } catch {
    return false;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE_SECONDS,
};
