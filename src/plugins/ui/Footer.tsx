import { business, siteConfig } from "@/site.config";
import { Container } from "./Container";
import { LogoMark } from "./Logo";
import styles from "./ui.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <Container>
        <div className={styles.footerInner}>
          <span className={styles.footerBrand}>
            <LogoMark size={20} /> {siteConfig.name}
          </span>
          <span>
            {business.address} · {business.phone} · Next.js on Vercel · Postgres on Neon ·{" "}
            <a href={siteConfig.repoUrl}>Source code</a>
          </span>
        </div>
      </Container>
    </footer>
  );
}
