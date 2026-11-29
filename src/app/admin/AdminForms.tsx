"use client";

import { useActionState, type ReactNode } from "react";
import styles from "@/components/booking.module.css";
import { addTimeOff, type FormState } from "./actions";

/** A submit button that asks "Are you sure?" first. */
export function ConfirmButton({ message, children, className, label }: { message: string; children: ReactNode; className?: string; label?: string }) {
  return (
    <button
      type="submit"
      className={className}
      aria-label={label}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}

export function TimeOffForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addTimeOff, {});
  return (
    <form action={action} className={styles.timeOffForm} key={state.success}>
      <div className={styles.field}>
        <label htmlFor="startDay">From</label>
        <input id="startDay" name="startDay" type="date" required />
      </div>
      <div className={styles.field}>
        <label htmlFor="endDay">To (optional)</label>
        <input id="endDay" name="endDay" type="date" />
      </div>
      <div className={styles.field}>
        <label htmlFor="startTime">Start time</label>
        <input id="startTime" name="startTime" type="time" />
      </div>
      <div className={styles.field}>
        <label htmlFor="endTime">End time</label>
        <input id="endTime" name="endTime" type="time" />
      </div>
      <div className={`${styles.field} ${styles.wide}`}>
        <label htmlFor="reason">Reason (shown only to you)</label>
        <input id="reason" name="reason" placeholder="Holiday, training day…" maxLength={80} />
      </div>
      <p className={`${styles.fieldHint} ${styles.wide}`}>Leave the times empty to block whole days.</p>
      {state.error && <p className={`${styles.fieldError} ${styles.wide}`}>{state.error}</p>}
      {state.success && (
        <p className={`${styles.success} ${styles.wide}`} role="status">
          {state.success}
        </p>
      )}
      <div className={styles.wide}>
        <button type="submit" className={styles.ctaPrimary} disabled={pending}>
          {pending ? "Saving…" : "Block this time"}
        </button>
      </div>
    </form>
  );
}
