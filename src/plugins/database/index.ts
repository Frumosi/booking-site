/**
 * Database plugin: stores bookings and time off.
 *
 * - No DATABASE_URL set  -> keeps data in memory (fine for trying things out,
 *   wiped whenever the server restarts). Set DEMO_MODE=true to fill it with
 *   sample bookings so the admin panel has something to show.
 * - DATABASE_URL set     -> uses Postgres (free: Neon via the Vercel Marketplace).
 *   Tables are created automatically on first use.
 *
 * Double bookings are impossible in Postgres: an exclusion constraint rejects any
 * two active bookings whose time ranges overlap, even if two people press "Book"
 * at the same moment. The memory store applies the same rule.
 */
import postgres from "postgres";
import { seedDemoData } from "@/lib/booking/demo";
import type { Booking, BookingStatus, Interval, NewBooking, TimeOff } from "@/lib/booking/types";
import { newManageToken, newReference } from "@/lib/booking/reference";

/** Thrown when the requested time overlaps another booking. */
export class SlotTakenError extends Error {
  constructor() {
    super("That time has just been booked by someone else.");
    this.name = "SlotTakenError";
  }
}

export type ListOptions = {
  from?: Date;
  to?: Date;
  statuses?: BookingStatus[];
  order?: "asc" | "desc";
  limit?: number;
  search?: string;
};

export interface Store {
  bookings: {
    create(input: NewBooking): Promise<Booking>;
    get(id: string): Promise<Booking | null>;
    byReference(reference: string): Promise<Booking | null>;
    list(opts?: ListOptions): Promise<Booking[]>;
    /** Blocked periods (start to end + buffer) of active bookings that touch a range. */
    busy(from: Date, to: Date): Promise<Interval[]>;
    setStatus(id: string, status: BookingStatus, cancelledBy?: "client" | "owner"): Promise<Booking | null>;
    /** Active bookings starting in a range that haven't had a reminder yet. */
    needingReminder(from: Date, to: Date): Promise<Booking[]>;
    markReminded(id: string, at?: Date): Promise<void>;
  };
  timeOff: {
    list(opts?: { from?: Date }): Promise<TimeOff[]>;
    overlapping(from: Date, to: Date): Promise<Interval[]>;
    create(input: { startAt: string; endAt: string; reason: string }): Promise<TimeOff>;
    remove(id: string): Promise<boolean>;
  };
}

const ACTIVE: BookingStatus[] = ["confirmed", "completed", "no_show"];
const isActive = (s: BookingStatus) => ACTIVE.includes(s);
const ms = (iso: string) => new Date(iso).getTime();

function matches(b: Booking, search?: string) {
  if (!search) return true;
  const q = search.toLowerCase();
  return [b.clientName, b.clientEmail, b.reference, b.serviceName].some((v) => v.toLowerCase().includes(q));
}

// ---------- In-memory store ----------

export type Memory = { bookings: Booking[]; timeOff: TimeOff[] };

export function memoryStore(source: Memory | (() => Memory) = { bookings: [], timeOff: [] }): Store {
  const get = typeof source === "function" ? source : () => source;
  const iso = (d?: Date) => (d ?? new Date()).toISOString();
  const find = (id: string) => get().bookings.find((b) => b.id === id) ?? null;

  return {
    bookings: {
      async create(input) {
        const start = ms(input.startAt);
        const end = ms(input.blockEndAt);
        const clash = get().bookings.some((b) => isActive(b.status) && start < ms(b.blockEndAt) && ms(b.startAt) < end);
        if (clash) throw new SlotTakenError();
        const b: Booking = {
          ...input,
          id: crypto.randomUUID(),
          reference: newReference(),
          manageToken: newManageToken(),
          status: "confirmed",
          createdAt: iso(),
          cancelledAt: null,
          cancelledBy: null,
          reminderSentAt: null,
        };
        get().bookings.push(b);
        return { ...b };
      },
      async get(id) {
        const b = find(id);
        return b ? { ...b } : null;
      },
      async byReference(reference) {
        const b = get().bookings.find((x) => x.reference === reference);
        return b ? { ...b } : null;
      },
      async list({ from, to, statuses, order = "asc", limit = 500, search } = {}) {
        return get()
          .bookings.filter(
            (b) =>
              (!from || ms(b.startAt) >= from.getTime()) &&
              (!to || ms(b.startAt) < to.getTime()) &&
              (!statuses || statuses.includes(b.status)) &&
              matches(b, search),
          )
          .sort((a, b) => (order === "asc" ? 1 : -1) * a.startAt.localeCompare(b.startAt))
          .slice(0, limit)
          .map((b) => ({ ...b }));
      },
      async busy(from, to) {
        return get()
          .bookings.filter((b) => isActive(b.status) && ms(b.startAt) < to.getTime() && ms(b.blockEndAt) > from.getTime())
          .map((b) => ({ start: ms(b.startAt), end: ms(b.blockEndAt) }));
      },
      async setStatus(id, status, cancelledBy) {
        const b = find(id);
        if (!b) return null;
        // Re-activating a cancelled booking could clash with one made since, so it's not allowed.
        if (b.status === "cancelled") return { ...b };
        b.status = status;
        if (status === "cancelled") {
          b.cancelledAt = iso();
          b.cancelledBy = cancelledBy ?? "owner";
        }
        return { ...b };
      },
      async needingReminder(from, to) {
        return get()
          .bookings.filter(
            (b) => b.status === "confirmed" && !b.reminderSentAt && ms(b.startAt) >= from.getTime() && ms(b.startAt) < to.getTime(),
          )
          .map((b) => ({ ...b }));
      },
      async markReminded(id, at) {
        const b = find(id);
        if (b) b.reminderSentAt = iso(at);
      },
    },
    timeOff: {
      async list({ from } = {}) {
        return get()
          .timeOff.filter((t) => !from || ms(t.endAt) > from.getTime())
          .sort((a, b) => a.startAt.localeCompare(b.startAt));
      },
      async overlapping(from, to) {
        return get()
          .timeOff.filter((t) => ms(t.startAt) < to.getTime() && ms(t.endAt) > from.getTime())
          .map((t) => ({ start: ms(t.startAt), end: ms(t.endAt) }));
      },
      async create({ startAt, endAt, reason }) {
        const t = { id: crypto.randomUUID(), startAt, endAt, reason, createdAt: iso() };
        get().timeOff.push(t);
        return t;
      },
      async remove(id) {
        const n = get().timeOff.length;
        get().timeOff = get().timeOff.filter((t) => t.id !== id);
        return get().timeOff.length < n;
      },
    },
  };
}

// ---------- Postgres store ----------

type BookingRow = {
  id: string;
  reference: string;
  manage_token: string;
  service_id: string;
  service_name: string;
  price_cents: number;
  start_at: Date;
  end_at: Date;
  block_end_at: Date;
  client_name: string;
  client_email: string;
  client_phone: string | null;
  notes: string | null;
  status: BookingStatus;
  created_at: Date;
  cancelled_at: Date | null;
  cancelled_by: "client" | "owner" | null;
  reminder_sent_at: Date | null;
};
type TimeOffRow = { id: string; start_at: Date; end_at: Date; reason: string; created_at: Date };

const isoOf = (d: Date) => new Date(d).toISOString();
const isoOrNull = (d: Date | null) => (d ? isoOf(d) : null);

function toBooking(r: BookingRow): Booking {
  return {
    id: r.id,
    reference: r.reference,
    manageToken: r.manage_token,
    serviceId: r.service_id,
    serviceName: r.service_name,
    priceCents: r.price_cents,
    startAt: isoOf(r.start_at),
    endAt: isoOf(r.end_at),
    blockEndAt: isoOf(r.block_end_at),
    clientName: r.client_name,
    clientEmail: r.client_email,
    clientPhone: r.client_phone,
    notes: r.notes,
    status: r.status,
    createdAt: isoOf(r.created_at),
    cancelledAt: isoOrNull(r.cancelled_at),
    cancelledBy: r.cancelled_by,
    reminderSentAt: isoOrNull(r.reminder_sent_at),
  };
}

const toTimeOff = (r: TimeOffRow): TimeOff => ({
  id: r.id,
  startAt: isoOf(r.start_at),
  endAt: isoOf(r.end_at),
  reason: r.reason,
  createdAt: isoOf(r.created_at),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function postgresStore(url: string): Store {
  const g = globalThis as unknown as { __bookingSql?: postgres.Sql };
  const sql = (g.__bookingSql ??= postgres(url, {
    ssl: url.includes("localhost") ? false : "require",
    max: 5,
    // Pooled connections (Neon, Supabase) don't support prepared statements.
    prepare: false,
    onnotice: () => {},
  }));

  let ready: Promise<unknown> | undefined;
  const init = () =>
    (ready ??= (async () => {
      await sql`create table if not exists bookings (
        id uuid primary key default gen_random_uuid(),
        reference text not null unique,
        manage_token text not null,
        service_id text not null,
        service_name text not null,
        price_cents integer not null,
        start_at timestamptz not null,
        end_at timestamptz not null,
        block_end_at timestamptz not null,
        client_name text not null,
        client_email text not null,
        client_phone text,
        notes text,
        status text not null default 'confirmed'
          check (status in ('confirmed', 'cancelled', 'completed', 'no_show')),
        created_at timestamptz not null default now(),
        cancelled_at timestamptz,
        cancelled_by text check (cancelled_by in ('client', 'owner')),
        reminder_sent_at timestamptz,
        check (end_at > start_at and block_end_at >= end_at),
        -- The database itself refuses overlapping active bookings, so a race between
        -- two visitors booking the same slot can never produce a double booking.
        constraint bookings_no_overlap exclude using gist (
          tstzrange(start_at, block_end_at, '[)') with &&
        ) where (status <> 'cancelled')
      )`;
      await sql`create index if not exists bookings_start on bookings (start_at)`;
      await sql`create table if not exists time_off (
        id uuid primary key default gen_random_uuid(),
        start_at timestamptz not null,
        end_at timestamptz not null,
        reason text not null default '',
        created_at timestamptz not null default now(),
        check (end_at > start_at)
      )`;
    })().catch((err) => {
      ready = undefined; // let the next request try again
      throw err;
    }));

  const isPgError = (err: unknown, code: string, constraint?: string) =>
    err instanceof postgres.PostgresError && err.code === code && (!constraint || err.constraint_name === constraint);

  return {
    bookings: {
      async create(input) {
        await init();
        // Retry on the (very unlikely) chance of a duplicate reference.
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const [row] = await sql<BookingRow[]>`
              insert into bookings (reference, manage_token, service_id, service_name, price_cents,
                start_at, end_at, block_end_at, client_name, client_email, client_phone, notes)
              values (${newReference()}, ${newManageToken()}, ${input.serviceId}, ${input.serviceName},
                ${input.priceCents}, ${input.startAt}, ${input.endAt}, ${input.blockEndAt},
                ${input.clientName}, ${input.clientEmail}, ${input.clientPhone}, ${input.notes})
              returning *`;
            return toBooking(row);
          } catch (err) {
            if (isPgError(err, "23P01", "bookings_no_overlap")) throw new SlotTakenError();
            if (isPgError(err, "23505") && attempt < 2) continue;
            throw err;
          }
        }
        throw new Error("Could not create a booking reference.");
      },
      async get(id) {
        if (!UUID.test(id)) return null;
        await init();
        const [row] = await sql<BookingRow[]>`select * from bookings where id = ${id}`;
        return row ? toBooking(row) : null;
      },
      async byReference(reference) {
        await init();
        const [row] = await sql<BookingRow[]>`select * from bookings where reference = ${reference}`;
        return row ? toBooking(row) : null;
      },
      async list({ from, to, statuses, order = "asc", limit = 500, search } = {}) {
        await init();
        const like = search ? `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
        const rows = await sql<BookingRow[]>`
          select * from bookings
          where true
            ${from ? sql`and start_at >= ${from}` : sql``}
            ${to ? sql`and start_at < ${to}` : sql``}
            ${statuses ? sql`and status in ${sql(statuses)}` : sql``}
            ${like ? sql`and (client_name ilike ${like} or client_email ilike ${like} or reference ilike ${like} or service_name ilike ${like})` : sql``}
          order by start_at ${order === "asc" ? sql`asc` : sql`desc`}
          limit ${limit}`;
        return rows.map(toBooking);
      },
      async busy(from, to) {
        await init();
        const rows = await sql<{ start_at: Date; block_end_at: Date }[]>`
          select start_at, block_end_at from bookings
          where status <> 'cancelled' and start_at < ${to} and block_end_at > ${from}`;
        return rows.map((r) => ({ start: new Date(r.start_at).getTime(), end: new Date(r.block_end_at).getTime() }));
      },
      async setStatus(id, status, cancelledBy) {
        if (!UUID.test(id)) return null;
        await init();
        // A cancelled booking stays cancelled: its slot may have been rebooked since.
        const [row] =
          status === "cancelled"
            ? await sql<BookingRow[]>`
                update bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = ${cancelledBy ?? "owner"}
                where id = ${id} and status <> 'cancelled' returning *`
            : await sql<BookingRow[]>`
                update bookings set status = ${status} where id = ${id} and status <> 'cancelled' returning *`;
        return row ? toBooking(row) : this.get(id);
      },
      async needingReminder(from, to) {
        await init();
        const rows = await sql<BookingRow[]>`
          select * from bookings
          where status = 'confirmed' and reminder_sent_at is null and start_at >= ${from} and start_at < ${to}
          order by start_at`;
        return rows.map(toBooking);
      },
      async markReminded(id, at = new Date()) {
        await init();
        await sql`update bookings set reminder_sent_at = ${at} where id = ${id}`;
      },
    },
    timeOff: {
      async list({ from } = {}) {
        await init();
        const rows = from
          ? await sql<TimeOffRow[]>`select * from time_off where end_at > ${from} order by start_at`
          : await sql<TimeOffRow[]>`select * from time_off order by start_at`;
        return rows.map(toTimeOff);
      },
      async overlapping(from, to) {
        await init();
        const rows = await sql<TimeOffRow[]>`select * from time_off where start_at < ${to} and end_at > ${from}`;
        return rows.map((r) => ({ start: new Date(r.start_at).getTime(), end: new Date(r.end_at).getTime() }));
      },
      async create({ startAt, endAt, reason }) {
        await init();
        const [row] = await sql<TimeOffRow[]>`
          insert into time_off (start_at, end_at, reason) values (${startAt}, ${endAt}, ${reason}) returning *`;
        return toTimeOff(row);
      },
      async remove(id) {
        if (!UUID.test(id)) return false;
        await init();
        const res = await sql`delete from time_off where id = ${id}`;
        return res.count > 0;
      },
    },
  };
}

// Neon from the Vercel Marketplace sets DATABASE_URL; older Vercel Postgres set POSTGRES_URL.
const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;

function sharedMemoryStore(): Store {
  const g = globalThis as unknown as { __bookingMemory?: Memory };
  return memoryStore(() => {
    if (!g.__bookingMemory) {
      g.__bookingMemory = { bookings: [], timeOff: [] };
      if (process.env.DEMO_MODE === "true") seedDemoData(g.__bookingMemory, new Date());
    }
    return g.__bookingMemory;
  });
}

export const db: Store = databaseUrl ? postgresStore(databaseUrl) : sharedMemoryStore();
export const usingRealDatabase = Boolean(databaseUrl);
export const demoMode = !databaseUrl && process.env.DEMO_MODE === "true";
