"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { IconArrowLeft, IconArrowRight, IconCalendar, IconCheck, IconClock, IconDownload, IconMail } from "@/components/Icons";
import styles from "@/components/booking.module.css";
import { formatDate, formatDuration, formatPrice, formatTime, formatWhen, weekdayOf } from "@/lib/booking/time";
import type { Service } from "@/lib/booking/types";
import { createBooking, type BookingFormData, type CreateBookingResult } from "./actions";

type Slot = { startAt: string; endAt: string; clock: string };
type Props = {
  services: Service[];
  days: { day: string; open: boolean }[];
  currency: string;
  timeZone: string;
  zone: string;
  initialService: string | null;
  initialDay: string | null;
};
type Step = "service" | "time" | "details" | "done";

const STEPS: { id: Exclude<Step, "done">; label: string }[] = [
  { id: "service", label: "Service" },
  { id: "time", label: "Date & time" },
  { id: "details", label: "Your details" },
];
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function partOfDay(clock: string) {
  const h = Number(clock.slice(0, 2));
  return h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
}

export function BookingFlow({ services, days, currency, timeZone, zone, initialService, initialDay }: Props) {
  const firstOpen = days.find((d) => d.open)?.day ?? null;
  const [step, setStep] = useState<Step>(initialService ? "time" : "service");
  const [serviceId, setServiceId] = useState<string | null>(initialService);
  const [day, setDay] = useState<string | null>(initialDay ?? firstOpen);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<CreateBookingResult | null>(null);
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);

  const service = services.find((s) => s.id === serviceId) ?? null;

  // Load free times whenever the service or day changes.
  useEffect(() => {
    if (!serviceId || !day) return;
    const ctrl = new AbortController();
    fetch(`/api/availability?service=${encodeURIComponent(serviceId)}&day=${day}`, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "Couldn't load times.");
        return r.json() as Promise<{ slots: Slot[] }>;
      })
      .then((d) => setSlots(d.slots))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setSlotsError(e.message || "Couldn't load times. Please try again.");
      });
    return () => ctrl.abort();
  }, [serviceId, day, reloadKey]);

  // Move keyboard and screen-reader focus to the new step's heading.
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  function chooseService(id: string) {
    setServiceId(id);
    setSlot(null);
    setSlots(null);
    setSlotsError(null);
    setNotice(null);
    setStep("time");
  }

  function chooseDay(d: string) {
    if (d === day) return;
    setDay(d);
    setSlot(null);
    setSlots(null);
    setSlotsError(null);
  }

  function submit(form: HTMLFormElement) {
    if (!service || !day || !slot) return;
    const fd = new FormData(form);
    const data: BookingFormData = {
      serviceId: service.id,
      day,
      clock: slot.clock,
      name: String(fd.get("name") ?? ""),
      email: String(fd.get("email") ?? ""),
      phone: String(fd.get("phone") ?? ""),
      notes: String(fd.get("notes") ?? ""),
      website: String(fd.get("website") ?? ""),
    };
    startTransition(async () => {
      try {
        const res = await createBooking(data);
        if (!res.ok && res.slotTaken) {
          // Someone else got there first: go back to the times, freshly loaded.
          setNotice(res.error);
          setSlot(null);
          setSlots(null);
          setReloadKey((k) => k + 1);
          setStep("time");
          return;
        }
        setResult(res);
        if (res.ok) {
          setStep("done");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      } catch {
        setResult({ ok: false, error: "We couldn't reach the server. Check your connection and try again." });
      }
    });
  }

  if (step === "done" && result?.ok) {
    return <Confirmation result={result} currency={currency} timeZone={timeZone} zone={zone} headingRef={headingRef} />;
  }

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const errors = result && !result.ok ? (result.fields ?? {}) : {};
  const groups = slots
    ? slots.reduce<Record<string, Slot[]>>((acc, s) => {
        (acc[partOfDay(s.clock)] ??= []).push(s);
        return acc;
      }, {})
    : {};

  return (
    <div className={styles.flow}>
      <div className={styles.flowMain}>
        <ol className={styles.stepper} aria-label="Booking progress">
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              className={i < stepIndex ? styles.stepDone : i === stepIndex ? styles.stepCurrent : undefined}
              aria-current={i === stepIndex ? "step" : undefined}
            >
              <span className={styles.stepNum}>{i < stepIndex ? <IconCheck size={14} /> : i + 1}</span>
              <span className={styles.stepLabel}>{s.label}</span>
            </li>
          ))}
        </ol>

        {step === "service" && (
          <section className={styles.panel} aria-labelledby="step-heading">
            <h2 id="step-heading" ref={headingRef} tabIndex={-1} className={styles.stepHeading}>
              Choose a service
            </h2>
            <ul className={styles.serviceOptions}>
              {services.map((s) => (
                <li key={s.id}>
                  <button type="button" className={`${styles.serviceOption} ${s.id === serviceId ? styles.selected : ""}`} onClick={() => chooseService(s.id)}>
                    <span className={styles.serviceOptionText}>
                      <strong>{s.name}</strong>
                      <span>{s.description}</span>
                    </span>
                    <span className={styles.serviceOptionMeta}>
                      <strong>{formatPrice(s.priceCents, currency)}</strong>
                      <span>{formatDuration(s.durationMinutes)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {step === "time" && service && (
          <section className={styles.panel} aria-labelledby="step-heading">
            <div className={styles.panelTop}>
              <h2 id="step-heading" ref={headingRef} tabIndex={-1} className={styles.stepHeading}>
                Pick a date and time
              </h2>
              <button type="button" className={styles.backLink} onClick={() => setStep("service")}>
                <IconArrowLeft size={16} /> Change service
              </button>
            </div>
            {notice && (
              <p className={styles.alert} role="alert">
                {notice}
              </p>
            )}
            <div className={styles.dayStrip} role="radiogroup" aria-label="Date">
              {days.map(({ day: d, open }) => {
                const [, m, dd] = d.split("-").map(Number);
                return (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={d === day}
                    aria-label={`${formatDate(`${d}T12:00:00Z`, "UTC")}${open ? "" : ", closed"}`}
                    disabled={!open}
                    className={`${styles.dayChip} ${d === day ? styles.selected : ""}`}
                    onClick={() => chooseDay(d)}
                  >
                    <span>{WEEKDAY[weekdayOf(d)]}</span>
                    <strong>{dd}</strong>
                    <span>{open ? MONTH[m - 1] : "Closed"}</span>
                  </button>
                );
              })}
            </div>

            <div className={styles.slotArea} aria-live="polite">
              {slotsError ? (
                <p className={styles.alert}>
                  {slotsError}{" "}
                  <button
                    type="button"
                    className={styles.inlineButton}
                    onClick={() => {
                      setSlotsError(null);
                      setReloadKey((k) => k + 1);
                    }}
                  >
                    Try again
                  </button>
                </p>
              ) : !slots ? (
                <div className={styles.slotSkeleton} aria-label="Loading times" />
              ) : slots.length === 0 ? (
                <div className={styles.empty}>
                  <IconCalendar size={22} />
                  <p>No free times on this day. Please try another date.</p>
                </div>
              ) : (
                Object.entries(groups).map(([label, list]) => (
                  <div key={label} className={styles.slotGroup}>
                    <h3>{label}</h3>
                    <div className={styles.slotGrid} role="radiogroup" aria-label={`${label} times`}>
                      {list.map((s) => (
                        <button
                          key={s.startAt}
                          type="button"
                          role="radio"
                          aria-checked={slot?.startAt === s.startAt}
                          className={`${styles.slot} ${slot?.startAt === s.startAt ? styles.selected : ""}`}
                          onClick={() => setSlot(s)}
                        >
                          {formatTime(s.startAt, timeZone)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
            <p className={styles.zoneNote}>All times are in {zone}, our local time.</p>
            <div className={styles.panelActions}>
              <button
                type="button"
                className={styles.ctaPrimary}
                disabled={!slot}
                onClick={() => {
                  setNotice(null);
                  setStep("details");
                }}
              >
                Continue <IconArrowRight size={18} />
              </button>
            </div>
          </section>
        )}

        {step === "details" && service && slot && (
          <section className={styles.panel} aria-labelledby="step-heading">
            <div className={styles.panelTop}>
              <h2 id="step-heading" ref={headingRef} tabIndex={-1} className={styles.stepHeading}>
                Your details
              </h2>
              <button type="button" className={styles.backLink} onClick={() => setStep("time")}>
                <IconArrowLeft size={16} /> Change time
              </button>
            </div>
            <form
              className={styles.detailsForm}
              onSubmit={(e) => {
                e.preventDefault();
                submit(e.currentTarget);
              }}
              noValidate
            >
              <Field label="Full name" name="name" autoComplete="name" required error={errors.name} />
              <Field label="Email" name="email" type="email" autoComplete="email" required error={errors.email} hint="We'll send your confirmation here." />
              <Field
                label="Phone (optional)"
                name="phone"
                type="tel"
                autoComplete="tel"
                error={errors.phone}
                hint="Only used if we need to reach you about this appointment."
              />
              <div className={styles.field}>
                <label htmlFor="notes">Anything we should know? (optional)</label>
                <textarea id="notes" name="notes" rows={3} maxLength={500} aria-invalid={Boolean(errors.notes)} />
                {errors.notes && <span className={styles.fieldError}>{errors.notes}</span>}
              </div>
              {/* Honeypot: hidden from people, tempting for bots. */}
              <div className={styles.hp} aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input id="website" name="website" tabIndex={-1} autoComplete="off" />
              </div>
              {result && !result.ok && !Object.keys(errors).length && (
                <p className={styles.alert} role="alert">
                  {result.error}
                </p>
              )}
              <div className={styles.panelActions}>
                <button type="submit" className={styles.ctaPrimary} disabled={pending}>
                  {pending ? "Booking…" : `Confirm booking · ${formatPrice(service.priceCents, currency)}`}
                </button>
              </div>
              <p className={styles.smallPrint}>Pay at the studio after your appointment. Free cancellation online until shortly before your visit.</p>
            </form>
          </section>
        )}
      </div>

      <aside className={styles.summary} aria-label="Booking summary">
        <h2>Summary</h2>
        {service ? (
          <dl>
            <div>
              <dt>Service</dt>
              <dd>{service.name}</dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>{formatDuration(service.durationMinutes)}</dd>
            </div>
            <div>
              <dt>When</dt>
              <dd>{slot ? formatWhen(slot.startAt, timeZone) : <span className={styles.muted}>Not chosen yet</span>}</dd>
            </div>
            <div className={styles.summaryTotal}>
              <dt>Price</dt>
              <dd>{formatPrice(service.priceCents, currency)}</dd>
            </div>
          </dl>
        ) : (
          <p className={styles.muted}>Choose a service to get started.</p>
        )}
      </aside>
    </div>
  );
}

function Field({
  label,
  name,
  error,
  hint,
  ...rest
}: { label: string; name: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const describedBy = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...rest} />
      {hint && !error && (
        <span id={`${name}-hint`} className={styles.fieldHint}>
          {hint}
        </span>
      )}
      {error && (
        <span id={`${name}-error`} className={styles.fieldError}>
          {error}
        </span>
      )}
    </div>
  );
}

function Confirmation({
  result,
  currency,
  timeZone,
  zone,
  headingRef,
}: {
  result: Extract<CreateBookingResult, { ok: true }>;
  currency: string;
  timeZone: string;
  zone: string;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <section className={styles.confirm} aria-labelledby="done-heading">
      <span className={styles.confirmIcon}>
        <IconCheck size={30} />
      </span>
      <h2 id="done-heading" ref={headingRef} tabIndex={-1} className="display">
        You&apos;re booked!
      </h2>
      <p className={styles.confirmLede}>
        {result.clientEmailed ? (
          <>
            <IconMail size={16} /> We&apos;ve emailed a confirmation to <strong>{result.clientEmail}</strong>.
          </>
        ) : (
          <>
            {result.emailEnabled
              ? "We couldn't send a confirmation email just now, so keep this page or note your reference below."
              : "Email confirmations are switched off on this demo, so keep this page or note your reference below."}
          </>
        )}
      </p>
      <dl className={styles.confirmDetails}>
        <div>
          <dt>Service</dt>
          <dd>{result.serviceName}</dd>
        </div>
        <div>
          <dt>When</dt>
          <dd>
            {formatDate(result.startAt, timeZone)}
            <br />
            <span className={styles.muted}>
              <IconClock size={14} /> {formatTime(result.startAt, timeZone)} – {formatTime(result.endAt, timeZone)} {zone}
            </span>
          </dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>{formatPrice(result.priceCents, currency)}, pay at the studio</dd>
        </div>
        <div>
          <dt>Reference</dt>
          <dd className="mono">{result.reference}</dd>
        </div>
      </dl>
      <div className={styles.confirmActions}>
        <a href={result.icsPath} className={styles.ctaPrimary}>
          <IconDownload size={18} /> Add to calendar
        </a>
        <Link href={result.managePath} className={styles.ctaSecondary}>
          View or cancel booking
        </Link>
      </div>
    </section>
  );
}
