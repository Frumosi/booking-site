# Booking Site

[![CI](https://github.com/Frumosi/booking-site/actions/workflows/ci.yml/badge.svg)](https://github.com/Frumosi/booking-site/actions/workflows/ci.yml)

An online booking system for a small business. Clients pick a service and a free time, get an email confirmation with a calendar invite, and can cancel from a private link. The owner manages the diary in a password-protected admin panel, blocks holidays, and is emailed about every new booking and cancellation. A daily job emails clients a reminder the day before.

The demo business is a fictional barbershop, **Harbor Lane Studio**. Its name, services, prices, opening hours and time zone all live in one file ([`src/site.config.ts`](src/site.config.ts)), so the same code works for a salon, a physio, a tutor or a dog groomer.

**Live site:** https://booking-site-three.vercel.app

Runs entirely on free tiers: Vercel (hosting and cron), Neon (Postgres) and Resend (email).

![Home page](docs/screenshots/home.png)

| Picking a time | Booking confirmed |
|---|---|
| ![Date and time step](docs/screenshots/booking.png) | ![Confirmation with calendar invite](docs/screenshots/confirmation.png) |

| Admin panel (dark mode) | Phone |
|---|---|
| ![Admin bookings dashboard](docs/screenshots/admin-dark.png) | ![Booking on a phone](docs/screenshots/mobile.png) |

<sub>Screenshots use the built-in demo data (`DEMO_MODE=true`).</sub>

## Features

**For clients**
- Three-step booking: service, date and time, details. No account needed.
- Only genuinely free times are offered, worked out live from opening hours, existing bookings, a cleanup buffer between appointments, minimum notice and time off.
- Confirmation email with an `.ics` calendar invite attached, plus an "Add to calendar" button.
- A private manage link (secret token, no login) to view or cancel. Online cancellation closes 4 hours before the appointment.
- Reminder email the day before.

**For the owner**
- Admin dashboard: today's bookings, next 7 days, revenue over 30 days and the cancellation/no-show rate.
- Upcoming, past and cancelled views grouped by day, with search by name, email or reference.
- Cancel a booking (the client is emailed an apology automatically), or mark it completed or no-show.
- Block time off (whole days or a few hours). It warns if existing bookings fall inside it.
- Email for every new booking (reply goes straight to the client) and every client cancellation.

**Engineering**
- **No double bookings, even under a race.** A Postgres exclusion constraint (`EXCLUDE USING gist (tstzrange(start_at, block_end_at) WITH &&)`) makes the database refuse overlapping active bookings. A test fires 8 simultaneous requests for the same slot at a real Postgres and checks exactly one wins.
- **Time zones done right.** Opening hours are local ("9 AM in New York"), bookings are stored in UTC, and conversion uses the built-in `Intl` API with no date library. Tests cover daylight-saving changes and half-hour offsets.
- **Emails never block a booking.** If Resend is down, the booking still succeeds and the confirmation page says the email couldn't be sent.
- **Security:** HMAC-signed HTTP-only admin cookie, constant-time password and token comparison, a bearer secret on the cron endpoint, rate limiting and a honeypot field on the booking form, all client text HTML-escaped in emails, and LIKE wildcards escaped in search.
- **Accessible:** real radio groups for days and times, labelled fields with inline errors, focus moved to each new step's heading, status shown in words not only colour, light and dark themes.

## Architecture

```mermaid
flowchart LR
    Client(["Client"]) -- "book / cancel" --> App
    Owner(["Owner"]) -- "admin panel" --> App
    subgraph Vercel["Vercel (Next.js 16)"]
        App["Pages, server actions<br/>and API routes"]
        Cron["Vercel Cron<br/>daily 14:00 UTC"] -- "GET /api/cron/reminders<br/>Bearer CRON_SECRET" --> App
    end
    App -- "bookings, time off" --> DB[("Neon Postgres<br/>exclusion constraint")]
    App -- "confirmations, cancellations,<br/>reminders (+ .ics)" --> Resend["Resend email"]
    Resend --> Client
    Resend --> Owner
```

### How a booking is made

1. The booking page asks `GET /api/availability?service=…&day=…` for free times.
2. [`slotsForDay`](src/lib/booking/availability.ts) walks the day's opening hours in 15-minute steps and drops any start that is too soon, runs past closing, or would overlap a booking (plus its 10-minute cleanup buffer) or time off.
3. On submit, a server action validates the form with Zod, **recomputes** the free times (never trusting the browser), and inserts the booking.
4. If someone else took the slot a moment earlier, the database's exclusion constraint rejects the insert, and the client is sent back to pick another time.
5. The client and owner emails are sent in parallel. A failed email is logged, never fatal.

### Data model

| Table | Purpose |
|---|---|
| `bookings` | Service, price, start, end, `block_end_at` (end plus cleanup buffer), client details, status (`confirmed`, `completed`, `no_show`, `cancelled`), reference, manage token, reminder time. The exclusion constraint covers every non-cancelled row. |
| `time_off` | Start, end and reason for periods nobody can book. |

The service name and price are copied onto each booking, so changing prices later doesn't rewrite history or revenue figures. Tables are created automatically on first use.

## Tech stack

| Area | Choice |
|---|---|
| App | Next.js 16 (App Router, Cache Components, Server Actions), React 19, TypeScript (strict) |
| Data | Postgres via `postgres.js` (Neon); in-memory store with the same rules for local dev and tests |
| Email | Resend HTTP API, HTML + plain text, `.ics` attachments |
| Scheduling | Vercel Cron (daily reminders) |
| Validation | Zod |
| Tests | Vitest (unit + real-Postgres integration), Playwright (end-to-end, desktop and mobile) |
| CI/CD | GitHub Actions; Vercel deploys every push to `main` |

## Testing and CI

```bash
npm test            # 45 unit tests: time zones, availability, booking rules, emails, .ics, stats, auth
npm run test:db     # 8 tests against a real Postgres (needs TEST_DATABASE_URL)
npm run test:e2e    # 12 Playwright tests against a production build (desktop + Pixel 7)
npm run lint
npm run typecheck
```

The [CI workflow](.github/workflows/ci.yml) runs three jobs on every push and pull request:

| Job | What it does |
|---|---|
| Lint, typecheck, unit tests, build | Fast checks, then a production build that is saved for the e2e job |
| Database tests | Starts a **Postgres 17 service container** and runs the store against it, including the double-booking race |
| End-to-end tests | Reuses the build and drives the real app in Chromium: booking, validation, calendar download, client cancellation, admin login, owner cancellation, time off, API auth |

The booking rules take their dependencies (store, email sender, clock) as arguments, so tests can freeze time, make emails fail, and check exactly which emails would be sent.

## Run it locally

Requires Node.js 22+.

```bash
npm install
cp .env.example .env.local   # DEMO_MODE=true is already set
npm run dev
```

Open http://localhost:3000. With no database, data is kept in memory and `DEMO_MODE=true` fills the diary with sample bookings. Emails are printed to the terminal until you add `RESEND_API_KEY`. Log in at `/admin` with the `ADMIN_PASSWORD` from `.env.local`.

## Deploy your own (all free)

1. **Vercel:** import this repo at [vercel.com/new](https://vercel.com/new).
2. **Database:** in the Vercel project, open **Storage**, choose **Neon** from the Marketplace, create a free database and connect it to the project. This sets `DATABASE_URL`.
3. **Environment variables** (Project → Settings → Environment Variables):

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SITE_URL` | Your live URL, e.g. `https://my-booking.vercel.app` |
   | `ADMIN_PASSWORD` | A long password for `/admin` |
   | `AUTH_SECRET` | `openssl rand -base64 32` |
   | `CRON_SECRET` | `openssl rand -hex 32` (Vercel Cron sends it automatically) |
   | `RESEND_API_KEY` | From [resend.com](https://resend.com) (free) |
   | `EMAIL_FROM` | `Harbor Lane Studio <onboarding@resend.dev>`, or an address on your verified domain |
   | `OWNER_EMAIL` | Where new-booking notices go |
   | `BUSINESS_TIMEZONE` | Optional, e.g. `Europe/Bucharest`. Defaults to `America/New_York` |

4. Redeploy so the variables take effect.

> **Resend without your own domain** can only deliver to the email address you signed up with. Owner notices work straight away; client confirmations to other addresses start working once you verify a domain in Resend. Bookings work either way, and the confirmation page tells the client if their email couldn't be sent.

## API

| Endpoint | Description |
|---|---|
| `GET /api/availability?service=<id>&day=YYYY-MM-DD` | Free start times for a day, as UTC instants and local clock times |
| `GET /api/bookings/<reference>/ics?token=<token>` | Calendar file for a booking (needs the private token) |
| `GET /api/cron/reminders` | Sends due reminders. Requires `Authorization: Bearer <CRON_SECRET>` |
| `GET /api/health` | Liveness check, and whether Postgres or memory is in use |

## Project structure

```
src/
  site.config.ts        business name, services, prices, opening hours, booking rules
  app/
    page.tsx            home: services, hours, live "next available" times
    book/               the three-step booking flow (client component + server action)
    booking/[reference] manage page: view, add to calendar, cancel
    admin/              dashboard, booking list, time off (server actions)
    api/                availability, .ics download, cron reminders, health
  lib/booking/          availability, time zones, booking service, emails, .ics, stats (pure, unit tested)
  plugins/              reusable pieces from my website starter kit: ui, auth, database, email, seo, api
tests/
  unit/                 Vitest
  integration/          Vitest against real Postgres
  e2e/                  Playwright
.github/workflows/      ci.yml
```

Built on my [website starter kit](https://github.com/Frumosi/website-starter-kit), same as my [uptime dashboard](https://github.com/Frumosi/uptime-dashboard).
