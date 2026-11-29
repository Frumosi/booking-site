import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { IconArrowRight, IconCalendar, IconCheck, IconClock, IconMail, IconPhone, IconPin } from "@/components/Icons";
import styles from "@/components/booking.module.css";
import { bookings } from "@/lib/booking";
import { bookingWindow } from "@/lib/booking/availability";
import { formatClock, formatDate, formatDuration, formatPrice, formatTime, zoneLabel } from "@/lib/booking/time";
import { Container } from "@/plugins/ui";
import { business } from "@/site.config";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function Home() {
  return (
    <>
      <section className={styles.homeHero}>
        <Container>
          <div className={styles.homeHeroGrid}>
            <div>
              <p className={styles.eyebrow}>
                <IconCheck size={14} /> Instant confirmation by email
              </p>
              <h1 className={`display ${styles.homeTitle}`}>
                Look sharp.
                <br />
                <span>Book in under a minute.</span>
              </h1>
              <p className={styles.homeLede}>
                {business.tagline} Pick a service, choose a time that suits you, and you&apos;re booked. No account, no phone tag.
              </p>
              <div className={styles.heroActions}>
                <Link href="/book" className={styles.ctaPrimary}>
                  Book an appointment <IconArrowRight size={18} />
                </Link>
                <Link href="#services" className={styles.ctaSecondary}>
                  See services &amp; prices
                </Link>
              </div>
              <ul className={styles.trust}>
                <li>
                  <IconClock size={16} /> Open {openDaysSummary()}
                </li>
                <li>
                  <IconPin size={16} /> {business.address}
                </li>
              </ul>
            </div>
            <aside className={styles.nextCard} aria-labelledby="next-available">
              <div className={styles.nextCardHead}>
                <span className={styles.nextIcon}>
                  <IconCalendar size={20} />
                </span>
                <div>
                  <h2 id="next-available">Next available</h2>
                  <p>{business.services[0].name}, {formatDuration(business.services[0].durationMinutes)}</p>
                </div>
              </div>
              <Suspense fallback={<div className={styles.nextSkeleton} aria-label="Loading available times" />}>
                <NextAvailable />
              </Suspense>
            </aside>
          </div>
        </Container>
      </section>

      <section id="services" className={styles.block}>
        <Container>
          <div className={styles.blockHead}>
            <h2 className="display">Services</h2>
            <p>Every appointment includes a consultation. Prices are what you pay, with no extras at the till.</p>
          </div>
          <ul className={styles.serviceGrid}>
            {business.services.map((s) => (
              <li key={s.id} className={styles.serviceCard}>
                <div className={styles.serviceTop}>
                  <h3>{s.name}</h3>
                  <span className={styles.price}>{formatPrice(s.priceCents, business.currency)}</span>
                </div>
                <p>{s.description}</p>
                <div className={styles.serviceBottom}>
                  <span className={styles.duration}>
                    <IconClock size={15} /> {formatDuration(s.durationMinutes)}
                  </span>
                  <Link href={`/book?service=${s.id}`} className={styles.textLink} aria-label={`Book ${s.name}`}>
                    Book <IconArrowRight size={15} />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section className={styles.block}>
        <Container>
          <div className={styles.blockHead}>
            <h2 className="display">How it works</h2>
          </div>
          <ol className={styles.steps}>
            <li>
              <span>1</span>
              <h3>Choose a service</h3>
              <p>See the price and how long it takes before you commit.</p>
            </li>
            <li>
              <span>2</span>
              <h3>Pick a time</h3>
              <p>Only times that are really free are shown, live from the diary.</p>
            </li>
            <li>
              <span>3</span>
              <h3>Get your confirmation</h3>
              <p>An email with a calendar invite and a link to cancel if plans change.</p>
            </li>
          </ol>
        </Container>
      </section>

      <section className={styles.block}>
        <Container>
          <div className={styles.infoGrid}>
            <div className={styles.infoCard}>
              <h2 className="display">Opening hours</h2>
              <table className={styles.hoursTable}>
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                    const ranges = business.hours[d as 0];
                    return (
                      <tr key={d}>
                        <th scope="row">{DAY_NAMES[d]}</th>
                        <td>{ranges ? ranges.map(([a, b]) => `${formatClock(a)} – ${formatClock(b)}`).join(", ") : <span className={styles.muted}>Closed</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className={styles.infoCard}>
              <h2 className="display">Find us</h2>
              <ul className={styles.contactList}>
                <li>
                  <IconPin /> {business.address}
                </li>
                <li>
                  <IconPhone /> <a href={`tel:${business.phone.replace(/[^+\d]/g, "")}`}>{business.phone}</a>
                </li>
                <li>
                  <IconMail /> Confirmations come from our booking system. Reply to reach us.
                </li>
              </ul>
              <Link href="/book" className={styles.ctaPrimary}>
                Book an appointment <IconArrowRight size={18} />
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}

function openDaysSummary() {
  const open = [1, 2, 3, 4, 5, 6, 0].filter((d) => business.hours[d as 0]);
  const short = (d: number) => DAY_NAMES[d].slice(0, 3);
  return open.length ? `${short(open[0])}–${short(open[open.length - 1])}` : "by appointment";
}

async function NextAvailable() {
  await connection(); // depends on the current time and live bookings
  const service = business.services[0];
  const found: { startAt: string; day: string }[] = [];
  for (const { day, open } of bookingWindow(new Date(), bookings.schedule)) {
    if (!open) continue;
    const slots = await bookings.slots(service.id, day);
    for (const s of slots.slice(0, 3 - found.length)) found.push({ startAt: s.startAt, day });
    if (found.length >= 3) break;
  }
  if (found.length === 0) return <p className={styles.muted}>Fully booked for now. Please check back soon.</p>;
  const tz = business.timeZone;
  return (
    <>
      <ul className={styles.nextList}>
        {found.map((s) => (
          <li key={s.startAt}>
            <Link href={`/book?service=${service.id}&day=${s.day}`}>
              <span>{formatDate(s.startAt, tz, "short")}</span>
              <strong>{formatTime(s.startAt, tz)}</strong>
              <IconArrowRight size={16} />
            </Link>
          </li>
        ))}
      </ul>
      <p className={styles.nextNote}>Times shown in {zoneLabel(found[0].startAt, tz)}, our local time.</p>
    </>
  );
}
