"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkPassword, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "./session";

export type LoginState = { error?: string };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const password = String(formData.get("password") ?? "");
  if (!process.env.ADMIN_PASSWORD || !process.env.AUTH_SECRET) {
    return { error: "Login is not set up yet. Add ADMIN_PASSWORD and AUTH_SECRET to your .env file." };
  }
  if (!checkPassword(password)) {
    await new Promise((r) => setTimeout(r, 500)); // slow down guessing
    return { error: "Wrong password." };
  }
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await createSessionToken(), sessionCookieOptions);
  const next = String(formData.get("next") ?? "/admin");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/admin");
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
