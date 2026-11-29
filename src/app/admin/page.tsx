import Link from "next/link";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { IconCalendar, IconSearch, IconTrend, IconUsers, IconX } from "@/components/Icons";
import { StatusBadge } from "@/components/StatusBadge";
import styles from "@/components/booking.module.css";
import { addDays, formatDate, formatPrice, formatTime, toZoned, zonedToUtc } from "@/lib/booking/time";
import { dashboardStats, groupByDay } from "@/lib/booking/stats";
import type { Booking } from "@/lib/booking/types";
import { logout, SESSION_COOKIE, verifySessionToken } from "@/plugins/auth";
import { db, demoMode, usingRealDatabase, type ListOptions } from "@/plugins/database";
import { buildMetadata } from "@/plugins/seo";
import { Section } from "@/plugins/ui";
import { business, siteConfig } from "@/site.config";
import { cancelAsOwner, removeTimeOff, setOutcome } from "./actions";
import { ConfirmButton, TimeOffForm } from "./AdminForms";

export const metadata = buildMetadata({ title: "Admin", path: "/admin", noIndex: true });

const VIEWS = { upcoming: "Upcoming", past: "Past", cancelled: "Cancelled" } as const;
type View = keyof typeof VIEWS;

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <Section>
      <div className={styles.adminHead}>
        <div>
          <p className={styles.eyebrowPlain}>Admin</p>
          <h1 className={`display ${styles.pageTitle}`}>Bookings</h1>
        </div>
        <form action={logout}>
          <button type="submit" className={styles.ctaSecondary}>
            Log out
          </button>
        </form>
      </div>
      <Suspense fallback={<div className={styles.flowSkeleton} aria-label="Loading bookings" />}>
        <AdminContent searchParams={searchParams} />
      </Suspense>
    </Section>
  );
}

async function AdminContent({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  // proxy.ts already guards this page; checking again here is a safety net.
  await connection();
  const jar = await cookies();
  if (!(await verifySessionToken(jar.get(SESSION_COOKIE)?.value))) redirect("/login");

  const params = await searchParams;
  const view: View = typeof params.view === "string" && params.view in VIEWS ? (params.view as View) : "upcoming";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";

  const tz = business.timeZone;
  const now = new Date();
  const today = toZoned(now.getTime(), tz).day;
  const startOfToday = new Date(zonedToUtc(today, "00:00", tz));

  const query: ListOptions = q
    ? { search: q, order: "desc", limit: 100 }
    : view === "upcoming"
      ? { from: startOfToday, statuses: ["confirmed", "completed", "no_show"], order: "asc", limit: 200 }
      : view === "past"
        ? { to: startOfToday, statuses: ["completed", "no_show", "confirmed"], order: "desc", limit: 100 }
        : { statuses: ["cancelled"], order: "desc", limit: 100 };

  const [list, recent, timeOff] = await Promise.all([
    db.bookings.list(query),
    db.bookings.list({ from: new Date(zonedToUtc(addDays(today, -31), "00:00", tz)), to: new Date(zonedToUtc(addDays(today, 8), "00:00", tz)) }),
    db.timeOff.list({ from: now }),
  ]);
  const stats = dashboardStats(recent, now, tz);
  const money = (c: number) => formatPrice(c, business.currency);

  const warnings = [
    !usingRealDatabase && "No database is connected, so bookings are lost when the server restarts. Add DATABASE_URL (Neon).",
    !process.env.RESEND_API_KEY && "Emails are off. Add RESEND_API_KEY so clients and you get confirmations.",
    !siteConfig.ownerEmail && "No OWNER_EMAIL is set, so you won't be emailed about new bookings.",
    !process.env.CRON_SECRET && "CRON_SECRET is not set, so daily reminder emails can't run.",
  ].filter(Boolean) as string[];

  return (
    <>
      {demoMode && <p className={styles.notice}>Demo mode: showing sample bookings. Nothing here is real.</p>}
      {warnings.length > 0 && !demoMode && (
        <div className={styles.notice}>
          <strong>Setup checklist</strong>
          <ul>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.kpis}>
        <Kpi icon={<IconCalendar size={18} />} label="Today" value={String(stats.today)} hint={stats.today ? `${money(stats.todayRevenueCents)} booked` : "Nothing booked"} />
        <Kpi icon={<IconUsers size={18} />} label="Next 7 days" value={String(stats.nextWeek)} hint={`${money(stats.nextWeekRevenueCents)} booked`} />
        <Kpi icon={<IconTrend size={18} />} label="Revenue, 30 days" value={money(stats.revenue30Cents)} hint={`${stats.completed30} completed`} />
        <Kpi
          icon={<IconX size={18} />}
          label="Cancelled or no-show"
          value={stats.cancellationRate30 === null ? "–" : `${Math.round(stats.cancellationRate30 * 100)}%`}
          hint="Last 30 days"
        />
      </div>

      <section className={styles.panel}>
        <div className={styles.toolbar}>
          <nav className={styles.tabs} aria-label="Booking views">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <Link key={v} href={`/admin?view=${v}`} className={!q && v === view ? styles.tabActive : undefined} aria-current={!q && v === view ? "page" : undefined}>
                {VIEWS[v]}
              </Link>
            ))}
          </nav>
          <form className={styles.search} role="search" action="/admin">
            <IconSearch size={16} />
            <label htmlFor="q" className={styles.srOnly}>
              Search bookings
            </label>
            <input id="q" name="q" type="search" placeholder="Name, email or reference" defaultValue={q} />
          </form>
        </div>

        {q && (
          <p className={styles.muted}>
            {list.length} result{list.length === 1 ? "" : "s"} for “{q}”. <Link href="/admin">Clear search</Link>
          </p>
        )}

        {list.length === 0 ? (
          <div className={styles.empty}>
            <IconCalendar size={22} />
            <p>{q ? "No bookings match your search." : view === "upcoming" ? "No upcoming bookings yet. Share your booking link!" : "Nothing here yet."}</p>
          </div>
        ) : (
          groupByDay(list, tz).map(({ day, items }) => (
            <div key={day} className={styles.dayGroup}>
              <h2 className={styles.dayHeading}>
                {day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : formatDate(items[0].startAt, tz)}
                <span>
                  {items.length} booking{items.length === 1 ? "" : "s"}
                </span>
              </h2>
              <ul className={styles.bookingList}>
                {items.map((b) => (
                  <BookingRow key={b.id} b={b} now={now} />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className={styles.panel}>
        <div className={styles.panelTop}>
          <h2 className={styles.stepHeading}>Time off</h2>
        </div>
        <p className={styles.muted}>Block holidays or breaks so clients can&apos;t book them. Opening hours are set in the site config.</p>
        {timeOff.length > 0 && (
          <ul className={styles.timeOffList}>
            {timeOff.map((t) => (
              <li key={t.id}>
                <div>
                  <strong>{t.reason}</strong>
                  <span className={styles.muted}>{describeRange(t.startAt, t.endAt)}</span>
                </div>
                <form action={removeTimeOff}>
                  <input type="hidden" name="id" value={t.id} />
                  <button type="submit" className={styles.smallButton} aria-label={`Remove time off: ${t.reason}`}>
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <TimeOffForm />
      </section>
    </>
  );
}

function BookingRow({ b, now }: { b: Booking; now: Date }) {
  const tz = business.timeZone;
  const started = new Date(b.startAt) <= now;
  return (
    <li className={`${styles.bookingRow} ${b.status === "cancelled" ? styles.rowMuted : ""}`}>
      <div className={styles.rowTime}>
        <strong>{formatTime(b.startAt, tz)}</strong>
        <span>{formatTime(b.endAt, tz)}</span>
      </div>
      <div className={styles.rowClient}>
        <strong>{b.clientName}</strong>
        <a href={`mailto:${b.clientEmail}`}>{b.clientEmail}</a>
        {b.clientPhone && <span>{b.clientPhone}</span>}
        {b.notes && <p className={styles.rowNote}>“{b.notes}”</p>}
      </div>
      <div className={styles.rowService}>
        <span>{b.serviceName}</span>
        <span className={styles.muted}>
          {formatPrice(b.priceCents, business.currency)} · <span className="mono">{b.reference}</span>
        </span>
      </div>
      <div className={styles.rowStatus}>
        <StatusBadge status={b.status} />
        {b.status === "cancelled" && b.cancelledBy && <span className={styles.muted}>by {b.cancelledBy}</span>}
      </div>
      <div className={styles.rowActions}>
        {b.status === "confirmed" && !started && (
          <form action={cancelAsOwner}>
            <input type="hidden" name="id" value={b.id} />
            <ConfirmButton
              className={styles.smallDanger}
              message={`Cancel ${b.clientName}'s ${b.serviceName}? They'll get an email.`}
              label={`Cancel booking for ${b.clientName}`}
            >
              Cancel
            </ConfirmButton>
          </form>
        )}
        {b.status === "confirmed" && started && (
          <>
            <OutcomeButton id={b.id} status="completed" label="Done" aria={`Mark ${b.clientName} as completed`} />
            <OutcomeButton id={b.id} status="no_show" label="No-show" aria={`Mark ${b.clientName} as no-show`} />
          </>
        )}
        {(b.status === "completed" || b.status === "no_show") && <OutcomeButton id={b.id} status="confirmed" label="Undo" aria={`Undo status for ${b.clientName}`} />}
      </div>
    </li>
  );
}

function OutcomeButton({ id, status, label, aria }: { id: string; status: string; label: string; aria: string }) {
  return (
    <form action={setOutcome}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button type="submit" className={styles.smallButton} aria-label={aria}>
        {label}
      </button>
    </form>
  );
}

function Kpi({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint: string }) {
  return (
    <div className={styles.kpi}>
      <div className={styles.kpiLabel}>
        <span className={styles.kpiIcon}>{icon}</span>
        {label}
      </div>
      <div className={styles.kpiValue}>{value}</div>
      <div className={styles.kpiHint}>{hint}</div>
    </div>
  );
}

function describeRange(startAt: string, endAt: string) {
  const tz = business.timeZone;
  const s = toZoned(new Date(startAt).getTime(), tz);
  const e = toZoned(new Date(endAt).getTime(), tz);
  if (s.clock === "00:00" && e.clock === "00:00") {
    const last = new Date(new Date(endAt).getTime() - 1).toISOString();
    const firstLabel = formatDate(startAt, tz, "short");
    const lastLabel = formatDate(last, tz, "short");
    return firstLabel === lastLabel ? `${firstLabel}, all day` : `${firstLabel} to ${lastLabel}, all day`;
  }
  return `${formatDate(startAt, tz, "short")} ${formatTime(startAt, tz)} to ${formatDate(endAt, tz, "short")} ${formatTime(endAt, tz)}`;
}
