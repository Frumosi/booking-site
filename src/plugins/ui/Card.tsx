import type { ReactNode } from "react";
import styles from "./ui.module.css";

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className={styles.card}>
      {title && <h3>{title}</h3>}
      {children}
    </div>
  );
}

/** Lays cards out in a responsive grid. */
export function Grid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}
