import type { ReactNode } from "react";
import { Container } from "./Container";
import styles from "./ui.module.css";

export function Hero({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <section className={styles.hero}>
      <Container>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
        {actions && <div className={styles.heroActions}>{actions}</div>}
      </Container>
    </section>
  );
}

export function Section({ children }: { children: ReactNode }) {
  return (
    <section className={styles.section}>
      <Container>{children}</Container>
    </section>
  );
}
