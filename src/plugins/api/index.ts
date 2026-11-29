/**
 * API plugin: small helpers that make writing backend routes easy and safe.
 */
import { NextResponse } from "next/server";
import type { ZodType } from "zod";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function fail(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status });
}

/** Reads the JSON body and checks it against a schema. */
export async function parseBody<T>(req: Request, schema: ZodType<T>) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false as const, response: fail("Request body must be JSON.") };
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fields[key] ??= issue.message;
    }
    return { ok: false as const, response: fail("Please fix the highlighted fields.", 422, { fields }) };
  }
  return { ok: true as const, data: result.data };
}

/**
 * Basic rate limiter: max `limit` requests per `windowMs` per visitor.
 * It lives in memory, so on Vercel/Netlify each server instance counts
 * separately. Good enough to stop casual spam; use Upstash Redis for strict limits.
 */
const hits = new Map<string, { count: number; reset: number }>();

export function rateLimit(req: Request, opts: { limit?: number; windowMs?: number } = {}) {
  if (isRateLimited(clientIp(req.headers), opts)) {
    return fail("Too many requests. Please wait a minute and try again.", 429);
  }
  return null;
}

/** The visitor's IP address as reported by the hosting proxy. */
export function clientIp(headers: Headers) {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

/** True when this key has gone over the limit. Usable from server actions too. */
export function isRateLimited(key: string, { limit = 5, windowMs = 60_000 } = {}) {
  const ip = key;
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.reset < now) {
    hits.set(ip, { count: 1, reset: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}
