"use server";

import { refresh } from "next/cache";
import { bookings } from "@/lib/booking";

export type CancelState = { error?: string; done?: boolean };

export async function cancelBooking(_prev: CancelState, formData: FormData): Promise<CancelState> {
  const res = await bookings.cancelByClient(String(formData.get("reference") ?? ""), String(formData.get("token") ?? ""));
  if (!res.ok) return { error: res.error };
  refresh();
  return { done: true };
}
