import { Suspense } from "react";
import { connection } from "next/server";
import styles from "@/components/booking.module.css";
import { bookingWindow } from "@/lib/booking/availability";
import { bookings } from "@/lib/booking";
import { zoneLabel } from "@/lib/booking/time";
import { buildMetadata } from "@/plugins/seo";
import { Section } from "@/plugins/ui";
import { business } from "@/site.config";
import { BookingFlow } from "./BookingFlow";

export const metadata = buildMetadata({
  title: "Book an appointment",
  description: `Choose a service and a time at ${business.name}. Instant confirmation by email.`,
  path: "/book",
});

export default function BookPage({ searchParams }: PageProps<"/book">) {
  return (
    <Section>
      <div className={styles.pageHead}>
        <h1 className={`display ${styles.pageTitle}`}>Book an appointment</h1>
        <p className={styles.lede}>Three quick steps. You&apos;ll get a confirmation email straight away.</p>
      </div>
      <Suspense fallback={<div className={styles.flowSkeleton} aria-label="Loading booking form" />}>
        <Loader searchParams={searchParams} />
      </Suspense>
    </Section>
  );
}

async function Loader({ searchParams }: Pick<PageProps<"/book">, "searchParams">) {
  await connection(); // the bookable days depend on today's date
  const params = await searchParams;
  const now = new Date();
  const days = bookingWindow(now, bookings.schedule);
  const service = typeof params.service === "string" && bookings.findService(params.service) ? params.service : null;
  const day = typeof params.day === "string" && days.some((d) => d.day === params.day && d.open) ? params.day : null;
  return (
    <BookingFlow
      services={business.services}
      days={days}
      currency={business.currency}
      timeZone={business.timeZone}
      zone={zoneLabel(now.toISOString(), business.timeZone)}
      initialService={service}
      initialDay={day}
    />
  );
}
