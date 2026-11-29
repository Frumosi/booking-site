import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySessionToken } from "./session";

/** For API routes: true when the visitor is logged in. */
export async function isLoggedIn() {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value);
}
