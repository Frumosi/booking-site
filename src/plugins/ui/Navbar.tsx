import Link from "next/link";
import { siteConfig } from "@/site.config";
import { Container } from "./Container";
import { LogoMark } from "./Logo";
import styles from "./ui.module.css";

export function Navbar() {
  return (
    <header className={styles.navbar}>
      <Container>
        <nav className={styles.navInner} aria-label="Main">
          <Link href="/" className={styles.logo}>
            <LogoMark />
            <span>{siteConfig.name}</span>
          </Link>
          <ul className={styles.navLinks}>
            {siteConfig.nav.map((item) => (
              <li key={item.href} className={styles.navHide}>
                <Link href={item.href}>{item.label}</Link>
              </li>
            ))}
            <li>
              <Link href="/book" className={styles.navCta}>
                Book now
              </Link>
            </li>
          </ul>
        </nav>
      </Container>
    </header>
  );
}
