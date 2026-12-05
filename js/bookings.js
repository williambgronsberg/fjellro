/*
 * Every write that touches bookings or availability. Used by the public
 * cabin page (guests) and the CMS (owners/admin), and by the rules tests.
 *
 * `fs` is the set of Firestore functions to use, so the same code runs on
 * Firestore Lite in the browser and on the full SDK in Node tests:
 *   { doc, collection, runTransaction, writeBatch, serverTimestamp }
 */
import {
  availabilityId,
  claimSlots,
  guestFields,
  quote,
  setBookingSlots,
  slotKey,
  stayError,
  stayIsFree,
  weekOf,
  weekStart,
  weeksForStay,
  slotState,
} from "./core.js";

export class BookingError extends Error {
  constructor(code, fields = {}) {
    super(code);
    this.code = code;
    this.fields = fields;
  }
}

const weekRef = (fs, db, cabinId, week) => fs.doc(db, "availability", availabilityId(cabinId, week));

async function readWeeks(tx, fs, db, cabinId, weeks) {
  const docs = new Map();
  for (const w of weeks) {
    const snap = await tx.get(weekRef(fs, db, cabinId, w));
    docs.set(w, snap.exists() ? snap.data() : null);
  }
  return docs;
}

const statusFields = (b, updatedAt) => ({
  cabinId: b.cabinId,
  checkIn: b.checkIn,
  checkOut: b.checkOut,
  guests: b.guests,
  status: b.status,
  payment: b.payment,
  total: b.total,
  lang: b.lang,
  updatedAt,
});

/**
 * Guest booking request. Returns the new booking id (also the secret key
 * of the guest's status page). Throws BookingError with an i18n code.
 */
export async function createBooking(fs, db, { cabin, checkIn, checkOut, guests, contact, lang, termsAccepted, nowMs = Date.now() }) {
  const problem = stayError(cabin, checkIn, checkOut, guests, nowMs);
  if (problem) throw new BookingError(problem);
  const { values, errors } = guestFields(contact);
  if (Object.keys(errors).length) throw new BookingError("contact", errors);
  if (!termsAccepted) throw new BookingError("terms");
  const price = quote(cabin, checkIn, checkOut);
  if (!price) throw new BookingError("noPrice");

  const bookingRef = fs.doc(fs.collection(db, "bookings"));
  const id = bookingRef.id;
  const statusRef = fs.doc(db, "bookingStatus", id);
  const weeks = weeksForStay(checkIn, checkOut);
  const ts = fs.serverTimestamp();

  const booking = {
    cabinId: cabin.slug,
    ownerEmail: cabin.ownerEmail,
    checkIn,
    checkOut,
    nights: price.nights,
    guests,
    name: values.name,
    email: values.email,
    phone: values.phone,
    message: values.message,
    lang: lang === "en" ? "en" : "nb",
    status: "pending",
    payment: "unpaid",
    priceNight: price.priceNight,
    cleaningFee: price.cleaningFee,
    total: price.total,
    terms: cabin.terms,
    termsAccepted: true,
    ownerNote: "",
    createdAt: ts,
    updatedAt: ts,
  };

  try {
    await fs.runTransaction(db, async (tx) => {
      const docs = await readWeeks(tx, fs, db, cabin.slug, weeks);
      if (!stayIsFree(docs, checkIn, checkOut, Date.now())) throw new BookingError("unavailable");
      tx.set(bookingRef, booking);
      tx.set(statusRef, statusFields(booking, ts));
      for (const w of weeks) {
        const old = docs.get(w);
        tx.set(weekRef(fs, db, cabin.slug, w), {
          cabinId: cabin.slug,
          week: w,
          slots: claimSlots(old?.slots, w, checkIn, checkOut, id, ts),
          lastBooking: id,
          lastConfirm: old?.lastConfirm || "",
        });
      }
    });
  } catch (err) {
    if (err instanceof BookingError) throw err;
    // The rules refuse the write if a night was taken meanwhile, or the
    // cabin's price/terms changed since the page loaded.
    if (err?.code === "permission-denied" || err?.code === "failed-precondition" || err?.code === "aborted") {
      throw new BookingError("unavailable");
    }
    throw err;
  }
  return id;
}

/**
 * Owner/admin status change. action: confirm | decline | cancel | markPaid | markUnpaid.
 * `booking` is the booking data with its `id`. `note` replaces ownerNote if given.
 */
export async function changeBooking(fs, db, booking, action, { note } = {}) {
  const ref = fs.doc(db, "bookings", booking.id);
  const statusRef = fs.doc(db, "bookingStatus", booking.id);
  const weeks = weeksForStay(booking.checkIn, booking.checkOut);
  const ts = fs.serverTimestamp();
  const next = { status: booking.status, payment: booking.payment };
  if (action === "confirm") next.status = "confirmed";
  else if (action === "decline") next.status = "declined";
  else if (action === "cancel") next.status = "cancelled";
  else if (action === "markPaid") next.payment = "paid";
  else if (action === "markUnpaid") next.payment = "unpaid";
  else throw new BookingError("unknownAction");
  // confirm: slots become "confirmed"; decline/cancel: slots are released.
  const slotState = action === "confirm" ? "confirmed" : action === "decline" || action === "cancel" ? null : undefined;

  await fs.runTransaction(db, async (tx) => {
    const docs = slotState === undefined ? new Map() : await readWeeks(tx, fs, db, booking.cabinId, weeks);
    const update = { ...next, updatedAt: ts };
    if (note !== undefined) update.ownerNote = String(note).slice(0, 2000);
    tx.update(ref, update);
    tx.set(statusRef, statusFields({ ...booking, ...next }, ts));
    if (slotState !== undefined) {
      for (const w of weeks) {
        const old = docs.get(w);
        if (!old) continue;
        tx.set(weekRef(fs, db, booking.cabinId, w), {
          ...old,
          slots: setBookingSlots(old.slots, booking.id, slotState),
          ...(action === "confirm" ? { lastConfirm: booking.id } : {}),
        });
      }
    }
  });
  return next;
}

/**
 * Owner blocks (blocked = true) or opens nights. Only free nights can be
 * blocked and only the owner's own blocks can be opened; guest bookings
 * are left alone. Returns how many nights changed.
 */
export async function setBlockedNights(fs, db, cabinId, days, blocked) {
  const byWeek = new Map();
  for (const d of days) {
    const w = weekOf(d);
    if (!byWeek.has(w)) byWeek.set(w, []);
    byWeek.get(w).push(d);
  }
  let changed = 0;
  await fs.runTransaction(db, async (tx) => {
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
export async function loadWeeks(fs, db, cabinId, fromDay, toDay) {
  const out = new Map();
  const weeks = [];
  for (let w = weekOf(fromDay); weekStart(w) < toDay; w++) weeks.push(w);
  const snaps = await Promise.all(weeks.map((w) => fs.getDoc(weekRef(fs, db, cabinId, w))));
  snaps.forEach((s, i) => out.set(weeks[i], s.exists() ? s.data() : null));
  return out;
}
