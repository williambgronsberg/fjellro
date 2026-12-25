/* Firestore document shapes. firestore.rules enforces them on the server. */
import type { CategoryKey, RegionKey } from "./catalog.ts";

export type Lang = "nb" | "en";
export type I18n = { nb: string; en: string };

/** Anything with toMillis() (Firestore Timestamp) or a plain number of ms. */
export type TimeLike = { toMillis(): number } | number | null | undefined;

export type TermsText = { cancellation: string; deposit: string; payment: string; houseRules: string };
export type Terms = { version: number; nb: TermsText; en: TermsText };

export interface Cabin {
  slug: string;
  published: boolean;
  name: I18n;
  location: I18n;
  summary: I18n;
  description: I18n;
  amenities: I18n;
  sleeps: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  areaM2: number | null;
  priceNight: number | null;
  cleaningFee: number | null;
  minNights: number;
  terms: Terms;
  /** Catalogue category and region (src/lib/catalog.ts); "" = not set. Older docs may lack them. */
  category: CategoryKey | "";
  region: RegionKey | "";
  /** Where the cabin is, for search engines (structured data); null = not set. Inside GEO_BOUNDS. */
  geo: GeoPoint | null;
  updatedAt?: unknown;
}

export type GeoPoint = { lat: number; lng: number };

export interface Photo {
  id: string;
  mime: "image/webp" | "image/jpeg";
  thumb: string;
  width: number;
  height: number;
  alt: I18n;
  sort: number;
  /** Photographer and licence, shown under the photo, e.g. "Foto: Kari Nordmann, CC BY 4.0". Optional. */
  credit?: string;
}

export type SlotState = "pending" | "confirmed" | "blocked";
export type Slot = { b: string; s: SlotState; t: unknown };
export type Slots = Record<string, Slot | undefined>;

export interface WeekDoc {
  cabinId: string;
  week: number;
  slots: Slots;
  lastBooking: string;
  lastConfirm: string;
}

export type BookingStatus = "pending" | "confirmed" | "declined" | "cancelled";
export type ShownStatus = BookingStatus | "expired";
export type Payment = "unpaid" | "paid";
export type BookingAction = "confirm" | "decline" | "cancel" | "markPaid" | "markUnpaid";

export interface Booking {
  id: string;
  cabinId: string;
  checkIn: number;
  checkOut: number;
  nights: number;
  guests: number;
  name: string;
  email: string;
  phone: string;
  message: string;
  lang: Lang;
  status: BookingStatus;
  payment: Payment;
  priceNight: number;
  cleaningFee: number;
  total: number;
  terms: Terms;
  termsAccepted: true;
  ownerNote: string;
  /** Secret key of the guest's status page (bookingStatus/{statusKey}). */
  statusKey: string;
  createdAt: TimeLike;
  updatedAt: TimeLike;
}

/** The owner's bank account (ownerPayment/{email}): private to the owner and the admin. */
export interface OwnerPayment {
  /** 11 digits, no spaces. */
  account: string;
  holder: string;
  /** Days to pay after confirmation; null = no deadline. */
  days: number | null;
}

/** Where the guest pays, copied onto their status doc when the owner confirms. */
export interface PayInfo {
  account: string;
  holder: string;
  /** Last day to pay (day number), or null. */
  dueDay: number | null;
}

/** Public, PII-free mirror of a booking, stored under the booking's secret statusKey. */
export interface BookingStatusDoc {
  bookingId: string;
  cabinId: string;
  checkIn: number;
  checkOut: number;
  guests: number;
  status: BookingStatus;
  payment: Payment;
  total: number;
  lang: Lang;
  /** Only on confirmed bookings, if the owner has saved an account number. */
  pay?: PayInfo;
  createdAt: TimeLike;
  updatedAt: TimeLike;
}

export interface Member {
  role: "admin" | "owner";
  name?: string;
  invitedBy?: string;
  createdAt?: unknown;
}

export type PageKey = "home" | "about" | "contact" | "privacy";
export interface SitePage {
  title: I18n;
  lead: I18n;
  body: I18n;
  updatedAt?: unknown;
}

/** A cabin as the CMS sees it: with its owner, from the private cabinOwners doc. */
export type OwnedCabin = Cabin & { ownerEmail: string };

export interface OutboxMail {
  id: string;
  cabinId: string;
  to: string;
  subject: string;
  body: string;
  bookingId: string;
  lang: Lang;
  createdAt: TimeLike;
  sentAt: TimeLike;
}
