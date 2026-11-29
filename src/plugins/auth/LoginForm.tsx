"use client";

import { useActionState } from "react";
import { Button } from "@/plugins/ui/Button";
import styles from "./form.module.css";
import { login, type LoginState } from "./actions";

export function LoginForm({ next = "/admin" }: { next?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="next" value={next} />
      <div className={styles.field}>
        <label htmlFor="password">Admin password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {state.error && <span className={styles.error}>{state.error}</span>}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Log in"}
        </Button>
      </div>
    </form>
  );
}
