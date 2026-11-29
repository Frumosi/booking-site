"use client";

import { useActionState, useState } from "react";
import styles from "@/components/booking.module.css";
import { cancelBooking, type CancelState } from "./actions";

export function CancelForm({ reference, token }: { reference: string; token: string }) {
  const [state, action, pending] = useActionState<CancelState, FormData>(cancelBooking, {});
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className={styles.ctaDanger} onClick={() => setConfirming(true)}>
        Cancel appointment
      </button>
    );
  }
  return (
    <form action={action} className={styles.cancelConfirm}>
      <input type="hidden" name="reference" value={reference} />
      <input type="hidden" name="token" value={token} />
      <p>Are you sure? This frees the time for someone else and can&apos;t be undone.</p>
      {state.error && (
        <p className={styles.alert} role="alert">
          {state.error}
        </p>
      )}
      <div className={styles.confirmActions}>
        <button type="submit" className={styles.ctaDanger} disabled={pending}>
          {pending ? "Cancelling…" : "Yes, cancel it"}
        </button>
        <button type="button" className={styles.ctaSecondary} onClick={() => setConfirming(false)} disabled={pending}>
          Keep my appointment
        </button>
      </div>
    </form>
  );
}
