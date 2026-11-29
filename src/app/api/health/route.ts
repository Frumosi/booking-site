import { ok } from "@/plugins/api";
import { usingRealDatabase } from "@/plugins/database";

/** Visit /api/health to check the app itself is running. */
export function GET() {
  return ok({ status: "ok", database: usingRealDatabase ? "postgres" : "memory", time: new Date().toISOString() });
}
