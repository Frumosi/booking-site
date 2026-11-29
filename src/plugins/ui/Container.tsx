import type { ReactNode } from "react";
import styles from "./ui.module.css";

/** Centers content and keeps it to a readable width. */
export function Container({ children }: { children: ReactNode }) {
  return <div className={styles.container}>{children}</div>;
}
