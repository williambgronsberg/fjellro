/*
 * Every write that touches bookings or availability. Used by the public
 * cabin page (guests) and the CMS (owners/admin), and by the rules tests.
 *
 * `fs` is the set of Firestore functions to use, so the same code runs on
 * Firestore Lite in the browser and on the full SDK in Node tests:
 *   { doc, collection, runTransaction, serverTimestamp, getDoc }
 */
import {
  availabilityId,
  claimSlots,
  guestFields,
  quote,
  setBookingSlots,
  slotKey,
  slotState,
  stayError,
  stayIsFree,
  weekOf,
  weekStart,
  weeksForStay,
} from "./core.ts";
import type { Contact } from "./core.ts";
import type { Booking, BookingAction, BookingStatusDoc, PayInfo, BookingStatus, Cabin, Lang, Payment, SlotState, WeekDoc } from "./types.ts";

/* Minimal structural types, so both Firestore SDKs fit. */
type Ref = { id: string };
type Snap = { exists(): boolean; data(): unknown };
type Tx = {
  get(ref: Ref): Promise<Snap>;
  set(ref: Ref, data: object): unknown;
  update(ref: Ref, data: object): unknown;
};
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Fs = {
  doc: (...args: any[]) => Ref;
  collection: (...args: any[]) => any;
  runTransaction: (db: any, fn: (tx: any) => Promise<void>) => Promise<unknown>;
  serverTimestamp: () => unknown;
  getDoc: (ref: any) => Promise<Snap>;
};
/* eslint-enable @typescript-eslint/no-explicit-any */
type Db = unknown;

/**
 * Codes createBooking can fail with. Each is also a key in i18n `errors`
 * (nb + en), so the UI shows `t.errors[err.code]`.
 *  - stay and form problems: see StayErrorCode in core.ts, plus "contact" (see `fields`), "terms", "noPrice"
 *  - "unavailable": the nights were taken meanwhile (the calendar should reload; `cabin` is fresh)
 *  - "changed": the cabin's price, terms or limits changed since the page loaded; `cabin` holds the new data
 *  - "unpublished": the cabin is no longer bookable
 *  - "generic": anything else (network, contention); trying again may work
 */
export const BOOKING_FAILURES = ["unavailable", "changed", "unpublished", "generic"] as const;
export type BookingFailure = (typeof BOOKING_FAILURES)[number];

export class BookingError extends Error {
  code: string;
  fields: Record<string, string>;
  /** After "changed"/"unavailable": the cabin as it is now, for the page to refresh itself with. */
  cabin: Cabin | null;
  constructor(code: string, fields: Record<string, string> = {}, cabin: Cabin | null = null) {
    super(code);
    this.code = code;
    this.fields = fields;
    this.cabin = cabin;
  }
}

/**
 * Where a guest's booking is: the secret key goes in the URL fragment, which
 * is never sent to the server (or to logs and Referer headers), and the page
 * at /bestilling/ is a normal prerendered page, so the link can never 404.
 * Returns a vue-router location. Links sent before the change
 * (/bestilling/<key>) are redirected to this form by routes.ts.
 */
export const statusLocation = (lang: Lang, key: string) => ({ name: `booking-${lang === "en" ? "en" : "nb"}`, hash: `#${key}` });

const STATUS_KEY = /^[A-Za-z0-9]{24,64}$/;
/** The status key in a URL fragment ("#abc…"), or "" if there is none or it can't be one. */
export const statusKeyFromHash = (hash: string): string => {
  const key = String(hash || "").replace(/^#/, "");
  return STATUS_KEY.test(key) ? key : "";
};

const weekRef = (fs: Fs, db: Db, cabinId: string, week: number) => fs.doc(db, "availability", availabilityId(cabinId, week));

async function readWeeks(tx: Tx, fs: Fs, db: Db, cabinId: string, weeks: number[]) {
  const docs = new Map<number, WeekDoc | null>();
  for (const w of weeks) {
    const snap = await tx.get(weekRef(fs, db, cabinId, w));
    docs.set(w, snap.exists() ? (snap.data() as WeekDoc) : null);
  }
  return docs;
}

type StatusSource = Pick<Booking, "cabinId" | "checkIn" | "checkOut" | "guests" | "status" | "payment" | "total" | "lang">;
const statusFields = (bookingId: string, b: StatusSource, createdAt: unknown, updatedAt: unknown) => ({
  bookingId,
  cabinId: b.cabinId,
  checkIn: b.checkIn,
  checkOut: b.checkOut,
  guests: b.guests,
  status: b.status,
  payment: b.payment,
  total: b.total,
  lang: b.lang,
  createdAt,
  updatedAt,
});

/**
 * The guest's status-page key. Separate from the booking id, because the
 * booking id is visible to anyone in the public availability docs.
 */
export function newStatusKey(): string {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (n) => abc[n % 62]).join("");
}

export interface NewBooking {
  cabin: Cabin;
  checkIn: number | null;
  checkOut: number | null;
  guests: number;
  contact: Partial<Contact>;
  lang: Lang;
  termsAccepted: boolean;
  nowMs?: number;
}

/**
 * Guest booking request. Returns the secret key of the guest's status page. Throws BookingError with an i18n code.
 */
export async function createBooking(fs: Fs, db: Db, { cabin, checkIn, checkOut, guests, contact, lang, termsAccepted, nowMs = Date.now() }: NewBooking): Promise<string> {
  const problem = stayError(cabin, checkIn, checkOut, guests, nowMs);
  if (problem) throw new BookingError(problem);
  const inDay = checkIn as number;
  const outDay = checkOut as number;
  const { values, errors } = guestFields(contact);
  if (Object.keys(errors).length) throw new BookingError("contact", errors as Record<string, string>);
  if (!termsAccepted) throw new BookingError("terms");
  const price = quote(cabin, inDay, outDay);
  if (!price) throw new BookingError("noPrice");

  const bookingRef = fs.doc(fs.collection(db, "bookings"));
  const id = bookingRef.id;
  const statusKey = newStatusKey();
  const statusRef = fs.doc(db, "bookingStatus", statusKey);
  const weeks = weeksForStay(inDay, outDay);
  const ts = fs.serverTimestamp();

  const booking = {
    cabinId: cabin.slug,
    checkIn: inDay,
    checkOut: outDay,
    nights: price.nights,
    guests,
    name: values.name,
    email: values.email,
    phone: values.phone,
    message: values.message,
    lang: (lang === "en" ? "en" : "nb") as Lang,
    status: "pending" as BookingStatus,
    payment: "unpaid" as Payment,
    priceNight: price.priceNight,
    cleaningFee: price.cleaningFee,
    total: price.total,
    terms: cabin.terms,
    termsAccepted: true,
    ownerNote: "",
    statusKey,
    createdAt: ts,
    updatedAt: ts,
  };

  try {
    await fs.runTransaction(db, async (tx: Tx) => {
      const docs = await readWeeks(tx, fs, db, cabin.slug, weeks);
      if (!stayIsFree(docs, inDay, outDay, Date.now())) throw new BookingError("unavailable");
      tx.set(bookingRef, booking);
      tx.set(statusRef, statusFields(id, booking, ts, ts));
      for (const w of weeks) {
        const old = docs.get(w);
        tx.set(weekRef(fs, db, cabin.slug, w), {
          cabinId: cabin.slug,
          week: w,
          slots: claimSlots(old?.slots, w, inDay, outDay, id, ts),
          lastBooking: id,
          lastConfirm: old?.lastConfirm || "",
        });
      }
    });
  } catch (err) {
    if (err instanceof BookingError) throw err;
    // The rules refuse the write if a night was taken meanwhile, or the
    // cabin's price/terms changed since the page loaded. Find out which.
    const code = (err as { code?: string })?.code;
    if (code === "permission-denied" || code === "failed-precondition" || code === "aborted") {
      throw await diagnose(fs, db, cabin, inDay, outDay);
    }
    throw err;
  }
  return statusKey;
}

const sameCabin = (a: Cabin, b: Cabin) =>
  a.published === b.published && a.priceNight === b.priceNight && (a.cleaningFee ?? 0) === (b.cleaningFee ?? 0) &&
  a.minNights === b.minNights && (a.sleeps ?? null) === (b.sleeps ?? null) && a.terms?.version === b.terms?.version;

/** Why the rules refused a request: re-reads the cabin and its weeks. Never throws. */
async function diagnose(fs: Fs, db: Db, cabin: Cabin, checkIn: number, checkOut: number): Promise<BookingError> {
  try {
    const snap = await fs.getDoc(fs.doc(db, "cabins", cabin.slug));
    // Unpublished cabins can't be read by guests: the read is refused or the doc looks absent.
    const fresh = snap.exists() ? (snap.data() as Cabin) : null;
    if (!fresh || fresh.published !== true) return new BookingError("unpublished");
    if (!sameCabin(cabin, fresh)) return new BookingError("changed", {}, fresh);
    const weeks = await loadWeeks(fs, db, cabin.slug, checkIn, checkOut);
    if (!stayIsFree(weeks, checkIn, checkOut)) return new BookingError("unavailable", {}, fresh);
  } catch (err) {
    // A refused read of the cabin means it is no longer public; anything else is just a failure.
    if ((err as { code?: string })?.code === "permission-denied") return new BookingError("unpublished");
  }
  return new BookingError("generic");
}

/**
 * Owner/admin status change. `booking` is the booking data with its `id`.
 * `note` replaces ownerNote if given. `pay` (with "confirm") is shown to
 * the guest on their status page; later payment changes keep it.
 */
export async function changeBooking(fs: Fs, db: Db, booking: Booking, action: BookingAction, { note, pay }: { note?: string; pay?: PayInfo | null } = {}) {
  const ref = fs.doc(db, "bookings", booking.id);
  const statusRef = fs.doc(db, "bookingStatus", booking.statusKey);
  const weeks = weeksForStay(booking.checkIn, booking.checkOut);
  const ts = fs.serverTimestamp();
  const next: { status: BookingStatus; payment: Payment } = { status: booking.status, payment: booking.payment };
  if (action === "confirm") next.status = "confirmed";
  else if (action === "decline") next.status = "declined";
  else if (action === "cancel") next.status = "cancelled";
  else if (action === "markPaid") next.payment = "paid";
  else if (action === "markUnpaid") next.payment = "unpaid";
  else throw new BookingError("unknownAction");
  // confirm: slots become "confirmed"; decline/cancel: slots are released.
  const newSlotState: SlotState | null | undefined =
    action === "confirm" ? "confirmed" : action === "decline" || action === "cancel" ? null : undefined;

  await fs.runTransaction(db, async (tx: Tx) => {
    const docs = newSlotState === undefined ? new Map<number, WeekDoc | null>() : await readWeeks(tx, fs, db, booking.cabinId, weeks);
    // Marking paid/unpaid rewrites the status doc, so carry its payment details over.
    const kept = next.status !== "confirmed" ? null : action === "confirm" ? pay : ((await tx.get(statusRef)).data() as BookingStatusDoc | undefined)?.pay;
    const update: Record<string, unknown> = { ...next, updatedAt: ts };
    if (note !== undefined) update.ownerNote = String(note).slice(0, 2000);
    tx.update(ref, update);
    tx.set(statusRef, { ...statusFields(booking.id, { ...booking, ...next }, booking.createdAt, ts), ...(kept ? { pay: kept } : {}) });
    if (newSlotState !== undefined) {
      for (const w of weeks) {
        const old = docs.get(w);
        if (!old) continue;
        tx.set(weekRef(fs, db, booking.cabinId, w), {
          ...old,
          slots: setBookingSlots(old.slots, booking.id, newSlotState),
          ...(action === "confirm" ? { lastConfirm: booking.id } : {}),
        });
      }
    }
  });
  return next;
}

/** Give the guest of a confirmed, unpaid booking new payment details (the owner changed or added the account). */
export async function updatePayInfo(fs: Fs, db: Db, booking: Booking, pay: PayInfo): Promise<true> {
  const ts = fs.serverTimestamp();
  await fs.runTransaction(db, async (tx: Tx) => {
    tx.update(fs.doc(db, "bookings", booking.id), { updatedAt: ts });
    tx.set(fs.doc(db, "bookingStatus", booking.statusKey), { ...statusFields(booking.id, booking, booking.createdAt, ts), pay });
  });
  return true;
}

/**
 * Owner blocks (blocked = true) or opens nights. Only free nights can be
 * blocked and only the owner's own blocks can be opened; guest bookings
 * are left alone. Returns how many nights changed.
 */
export async function setBlockedNights(fs: Fs, db: Db, cabinId: string, days: number[], blocked: boolean): Promise<number> {
  const byWeek = new Map<number, number[]>();
  for (const d of days) {
    const w = weekOf(d);
    if (!byWeek.has(w)) byWeek.set(w, []);
    byWeek.get(w)!.push(d);
  }
  let changed = 0;
  await fs.runTransaction(db, async (tx: Tx) => {
    const docs = await readWeeks(tx, fs, db, cabinId, [...byWeek.keys()]);
    changed = 0;
    const now = Date.now();
    for (const [w, list] of byWeek) {
      const old = docs.get(w);
      const slots = { ...(old?.slots || {}) };
      for (const d of list) {
        const key = slotKey(d);
        const state = slotState(slots[key], now);
        if (blocked && state === "free") {
          slots[key] = { b: "owner", s: "blocked", t: fs.serverTimestamp() };
          changed++;
        } else if (!blocked && slots[key]?.b === "owner") {
          delete slots[key];
          changed++;
        }
      }
      tx.set(weekRef(fs, db, cabinId, w), {
        cabinId,
        week: w,
        slots,
        lastBooking: old?.lastBooking || "",
        lastConfirm: old?.lastConfirm || "",
      });
    }
  });
  return changed;
}

/** Week docs covering [fromDay, toDay) as a Map week -> data (public read). */
export async function loadWeeks(fs: Fs, db: Db, cabinId: string, fromDay: number, toDay: number) {
  const out = new Map<number, WeekDoc | null>();
  const weeks: number[] = [];
  for (let w = weekOf(fromDay); weekStart(w) < toDay; w++) weeks.push(w);
  const snaps = await Promise.all(weeks.map((w) => fs.getDoc(weekRef(fs, db, cabinId, w))));
  snaps.forEach((s, i) => out.set(weeks[i], s.exists() ? (s.data() as WeekDoc) : null));
  return out;
}
