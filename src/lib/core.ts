/*
 * Booking logic shared by the public site, the CMS and the tests.
 * Pure functions only (no Firebase, no DOM). firestore.rules enforces the
 * same rules on the server side: keep the two in step.
 *
 * Dates are whole days counted from 1970-01-01 (UTC), "day numbers".
 * A stay from checkIn to checkOut occupies the NIGHTS checkIn..checkOut-1.
 *
 * Availability lives in one document per cabin per week (Monday first):
 *   availability/{cabinId}_{week}
 *   { cabinId, week, lastBooking, lastConfirm, slots: { "0".."6": { b, s, t } } }
 * slot key = day - weekStart(week); b = booking id or "owner";
 * s = "pending" | "confirmed" | "blocked"; t = when the slot was taken.
 * A pending slot frees itself HOLD_HOURS after t, computed when read.
 */
import type { BookingAction, BookingStatus, Cabin, Lang, Payment, ShownStatus, Slot, SlotState, Slots, TimeLike, WeekDoc } from "./types.ts";

export const DAY_MS = 86400000;
export const HOLD_HOURS = 72;
export const HOLD_MS = HOLD_HOURS * 3600000;
/** Longest stay one online booking can claim (5 week documents, see firestore.rules). */
export const MAX_NIGHTS = 28;
export const MAX_GUESTS = 30;

export type NightState = "free" | SlotState;
export type WeekDocs = Map<number, WeekDoc | null | undefined> | Record<number, WeekDoc | null | undefined>;

export const dayFromIso = (iso: string | null | undefined): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return null;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== iso) return null;
  return ms / DAY_MS;
};
export const isoFromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
/** Today as a UTC day number. Booking code should use todayOslo(): the cabins are in Norway. */
export const todayDay = (nowMs = Date.now()) => Math.floor(nowMs / DAY_MS);

let osloParts: Intl.DateTimeFormat | undefined;
/**
 * Today's calendar date in Europe/Oslo (DST aware), as a day number, the
 * same unit as todayDay(). This is the "today" bookings are checked against.
 */
export function todayOslo(nowMs = Date.now()): number {
  osloParts ??= new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", year: "numeric", month: "2-digit", day: "2-digit" });
  const part = (type: string) => osloParts!.formatToParts(nowMs).find((p) => p.type === type)?.value ?? "";
  return dayFromIso(`${part("year")}-${part("month")}-${part("day")}`) ?? todayDay(nowMs);
}
export const dateOfDay = (day: number) => new Date(day * DAY_MS);

export const weekOf = (day: number) => Math.floor((day + 3) / 7);
export const weekStart = (week: number) => week * 7 - 3;
export const slotKey = (day: number) => String(day - weekStart(weekOf(day)));
export const availabilityId = (cabinId: string, week: number) => `${cabinId}_${week}`;

/** Week numbers a stay touches. */
export function weeksForStay(checkIn: number, checkOut: number): number[] {
  const weeks: number[] = [];
  for (let w = weekOf(checkIn); w <= weekOf(checkOut - 1); w++) weeks.push(w);
  return weeks;
}

export const millis = (t: TimeLike | unknown): number => {
  if (typeof t === "number") return t;
  if (t && typeof (t as { toMillis?: unknown }).toMillis === "function") return (t as { toMillis(): number }).toMillis();
  return 0;
};

/** "free" | "pending" | "confirmed" | "blocked" for one slot. */
export function slotState(slot: Slot | null | undefined, nowMs = Date.now()): NightState {
  if (!slot) return "free";
  if (slot.s === "pending") return millis(slot.t) + HOLD_MS < nowMs ? "free" : "pending";
  if (slot.s === "confirmed" || slot.s === "blocked") return slot.s;
  return "free";
}

/**
 * Night states for days in [fromDay, toDay), from a Map or object of
 * week -> availability document data (missing week = all free).
 */
export function nightStates(weekDocs: WeekDocs, fromDay: number, toDay: number, nowMs = Date.now()): Map<number, NightState> {
  const get = (w: number) => (weekDocs instanceof Map ? weekDocs.get(w) : weekDocs[w]);
  const out = new Map<number, NightState>();
  for (let d = fromDay; d < toDay; d++) {
    const doc = get(weekOf(d));
    out.set(d, slotState(doc?.slots?.[slotKey(d)], nowMs));
  }
  return out;
}

export function stayIsFree(weekDocs: WeekDocs, checkIn: number, checkOut: number, nowMs = Date.now()): boolean {
  for (const state of nightStates(weekDocs, checkIn, checkOut, nowMs).values()) if (state !== "free") return false;
  return true;
}

/**
 * New slots map for one week document when booking `bookingId` claims its
 * nights. `stamp` is what goes in t (serverTimestamp() in the browser).
 */
export function claimSlots(oldSlots: Slots | null | undefined, week: number, checkIn: number, checkOut: number, bookingId: string, stamp: unknown): Slots {
  const slots: Slots = { ...(oldSlots || {}) };
  const start = weekStart(week);
  for (let k = 0; k < 7; k++) {
    const day = start + k;
    if (day >= checkIn && day < checkOut) slots[String(k)] = { b: bookingId, s: "pending", t: stamp };
  }
  return slots;
}

/** Change the state of a booking's slots ("confirmed"), or release them (state null). */
export function setBookingSlots(oldSlots: Slots | null | undefined, bookingId: string, state: SlotState | null): Slots {
  const slots: Slots = {};
  for (const [k, v] of Object.entries(oldSlots || {})) {
    if (!v) continue;
    if (v.b !== bookingId) slots[k] = v;
    else if (state) slots[k] = { ...v, s: state };
  }
  return slots;
}

type Priced = Pick<Cabin, "priceNight" | "cleaningFee">;
export type Quote = { nights: number; priceNight: number; cleaningFee: number; total: number };

/** Price for a stay. Returns null if the owner hasn't set a nightly price. */
export function quote(cabin: Priced, checkIn: number, checkOut: number): Quote | null {
  const nights = checkOut - checkIn;
  if (!Number.isInteger(cabin.priceNight) || nights < 1) return null;
  const priceNight = cabin.priceNight as number;
  const cleaningFee = Number.isInteger(cabin.cleaningFee) ? (cabin.cleaningFee as number) : 0;
  return { nights, priceNight, cleaningFee, total: nights * priceNight + cleaningFee };
}

export const minNightsOf = (cabin: Pick<Cabin, "minNights">) => Math.max(1, Number.isInteger(cabin.minNights) ? cabin.minNights : 1);

export type StayErrorCode =
  | "checkInMissing" | "checkOutMissing" | "pastDate" | "afterCheckIn"
  | "minNights" | "tooManyNights" | "guestsMissing" | "tooManyGuests";

/** First problem with a stay as an i18n key, or null. */
export function stayError(
  cabin: Pick<Cabin, "minNights" | "sleeps">,
  checkIn: number | null | undefined,
  checkOut: number | null | undefined,
  guests: number,
  nowMs = Date.now(),
): StayErrorCode | null {
  if (checkIn == null) return "checkInMissing";
  if (checkOut == null) return "checkOutMissing";
  if (checkIn < todayOslo(nowMs)) return "pastDate";
  const nights = checkOut - checkIn;
  if (nights < 1) return "afterCheckIn";
  if (nights < minNightsOf(cabin)) return "minNights";
  if (nights > MAX_NIGHTS) return "tooManyNights";
  if (!Number.isInteger(guests) || guests < 1) return "guestsMissing";
  if (guests > (cabin.sleeps || MAX_GUESTS)) return "tooManyGuests";
  return null;
}

export const LIMITS = { name: 120, email: 254, phone: 25, message: 2000 } as const;
// No characters that mean something in a URL (?&#%), so an address can't
// smuggle extra mailto: parameters. Same pattern as isEmail in firestore.rules.
const EMAIL = /^[^\s@?&#%<>",;]+@[^\s@?&#%<>",;]+\.[^\s@?&#%<>",;]+$/;
const PHONE = /^[+0-9 ()-]{5,25}$/;

export type Contact = { name: string; email: string; phone: string; message: string };
export type ContactErrors = Partial<Record<keyof Contact, "required" | "tooLong" | "email" | "phone">>;

/** Guest contact fields: returns { values, errors } with i18n keys. */
export function guestFields({ name = "", email = "", phone = "", message = "" }: Partial<Contact>): { values: Contact; errors: ContactErrors } {
  const values: Contact = {
    name: String(name).replace(/\s+/g, " ").trim(),
    email: String(email).trim().toLowerCase(),
    phone: String(phone).trim(),
    message: String(message).replace(/\r\n?/g, "\n").trim(),
  };
  const errors: ContactErrors = {};
  if (!values.name) errors.name = "required";
  else if (values.name.length > LIMITS.name) errors.name = "tooLong";
  if (!values.email) errors.email = "required";
  else if (values.email.length > LIMITS.email || !EMAIL.test(values.email)) errors.email = "email";
  if (values.phone && !PHONE.test(values.phone)) errors.phone = "phone";
  if (values.message.length > LIMITS.message) errors.message = "tooLong";
  return { values, errors };
}

/** Booking states. Payment happens outside the app; owners mark "paid" by hand. */
export const STATUS: BookingStatus[] = ["pending", "confirmed", "declined", "cancelled"];
export const PAYMENT: Payment[] = ["unpaid", "paid"];

type StatusLike = { status: BookingStatus; createdAt: TimeLike | unknown; payment?: Payment };

/** What a booking shows as, with expiry of pending requests computed at read time. */
export function effectiveStatus(booking: StatusLike, nowMs = Date.now()): ShownStatus {
  if (booking.status === "pending" && millis(booking.createdAt) + HOLD_MS < nowMs) return "expired";
  return booking.status;
}

/** Status changes an owner may make, from the effective status. */
export function allowedActions(booking: StatusLike, nowMs = Date.now()): BookingAction[] {
  const s = effectiveStatus(booking, nowMs);
  if (s === "pending") return ["confirm", "decline"];
  if (s === "expired") return ["decline"];
  if (s === "confirmed") return booking.payment === "paid" ? ["markUnpaid", "cancel"] : ["markPaid", "cancel"];
  return [];
}

/** URL-safe cabin id from a name: lowercase, æøå folded, dashes. */
export function slugify(text: string): string {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "a")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}
export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

export const formatNok = (n: number, lang: Lang = "nb") =>
  new Intl.NumberFormat(lang === "en" ? "en-GB" : "nb-NO", { style: "currency", currency: "NOK", maximumFractionDigits: 0 }).format(n);
