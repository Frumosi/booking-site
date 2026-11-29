import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { IconCalendar, IconClock, IconDownload, IconPin } from "@/components/Icons";
import { StatusBadge } from "@/components/StatusBadge";
import styles from "@/components/booking.module.css";
import { bookings } from "@/lib/booking";
import { formatDate, formatDuration, formatPrice, formatTime, zoneLabel } from "@/lib/booking/time";
import { buildMetadata } from "@/plugins/seo";
import { Section } from "@/plugins/ui";
import { business } from "@/site.config";
import { CancelForm } from "./CancelForm";

export const metadata = buildMetadata({ title: "Your booking", path: "/booking", noIndex: true });

export default function ManageBookingPage({ params, searchParams }: PageProps<"/booking/[reference]">) {
  return (
    <Section>
      <Suspense fallback={<div className={styles.flowSkeleton} aria-label="Loading your booking" />}>
        <ManageBooking params={params} searchParams={searchParams} />
      </Suspense>
    </Section>
  );
}

async function ManageBooking({ params, searchParams }: PageProps<"/booking/[reference]">) {
  await connection();
  const [{ reference }, query] = await Promise.all([params, searchParams]);
  const token = typeof query.token === "string" ? query.token : "";
  const b = await bookings.findForClient(decodeURIComponent(reference), token);
  if (!b) notFound();

  const tz = business.timeZone;
  const minutes = Math.round((new Date(b.endAt).getTime() - new Date(b.startAt).getTime()) / 60_000);
  const upcoming = new Date(b.startAt) > new Date();
  const canCancel = bookings.canClientCancel(b);
  const icsPath = `/api/bookings/${b.reference}/ics?token=${encodeURIComponent(token)}`;

  return (
    <div className={styles.manage}>
      <div className={styles.pageHead}>
        <p className={styles.eyebrowPlain}>Booking {b.reference}</p>
        <h1 className={`display ${styles.pageTitle}`}>
          {b.status === "cancelled" ? "This appointment is cancelled" : upcoming ? `See you soon, ${b.clientName.split(" ")[0]}` : "Your appointment"}
        </h1>
      </div>

      <section className={styles.ticket}>
        <div className={styles.ticketHead}>
          <div>
            <h2>{b.serviceName}</h2>
            <p className={styles.muted}>
              {formatDuration(minutes)} · {formatPrice(b.priceCents, business.currency)}
            </p>
          </div>
          <StatusBadge status={b.status} />
        </div>
        <ul className={styles.ticketList}>
          <li>
            <IconCalendar /> {formatDate(b.startAt, tz)}
          </li>
          <li>
            <IconClock /> {formatTime(b.startAt, tz)} – {formatTime(b.endAt, tz)} {zoneLabel(b.startAt, tz)}
          </li>
          <li>
            <IconPin /> {business.name}, {business.address}
          </li>
        </ul>
        {b.status === "cancelled" ? (
          <div className={styles.confirmActions}>
            <Link href={`/book?service=${b.serviceId}`} className={styles.ctaPrimary}>
              Book another time
            </Link>
          </div>
        ) : b.status === "confirmed" && upcoming ? (
          <>
            <div className={styles.confirmActions}>
              <a href={icsPath} className={styles.ctaSecondary}>
                <IconDownload size={18} /> Add to calendar
              </a>
              {canCancel && <CancelForm reference={b.reference} token={token} />}
            </div>
            {!canCancel && (
              <p className={styles.smallPrint}>
                It&apos;s too close to your appointment to cancel online. Please call us on <a href={`tel:${business.phone.replace(/[^+\d]/g, "")}`}>{business.phone}</a>.
              </p>
            )}
          </>
        ) : null}
      </section>
    </div>
  );
}
