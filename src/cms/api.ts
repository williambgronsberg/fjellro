/*
 * CMS reads and writes. Owners see only their own cabins, bookings and
 * outbox; the admin sees everything. firestore.rules enforces this; the
 * queries below are shaped so the rules can prove them.
 *
 * Who owns a cabin is kept in a private doc, cabinOwners/{slug}, not on
 * the public cabin. Owners find their cabins there, and read bookings and
 * outbox per cabin, so access always follows the cabin's current owner.
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore/lite";
import { millis } from "../lib/core.ts";
import { normalizeCabin } from "../lib/data.ts";
import { db } from "../lib/firebase.ts";
import type { CategoryKey, RegionKey } from "../lib/catalog.ts";
import type { Booking, Cabin, Member, OutboxMail, OwnedCabin, OwnerPayment, PageKey, Photo, SitePage, Terms } from "../lib/types.ts";
import { session } from "./session.ts";

/** slug -> owner email, for every cabin the signed-in member may manage. */
async function owners(): Promise<Map<string, string>> {
  const ref = collection(db, "cabinOwners");
  const snap = await getDocs(session.isAdmin ? ref : query(ref, where("ownerEmail", "==", session.email)));
  return new Map(snap.docs.map((d) => [d.id, (d.data() as { ownerEmail: string }).ownerEmail]));
}

export async function myCabins(): Promise<OwnedCabin[]> {
  const own = await owners();
  let cabins: Cabin[];
  if (session.isAdmin) {
    cabins = (await getDocs(collection(db, "cabins"))).docs.map((d) => normalizeCabin(d.data() as Cabin));
  } else {
    const snaps = await Promise.all([...own.keys()].map((slug) => getDoc(doc(db, "cabins", slug))));
    cabins = snaps.filter((s) => s.exists()).map((s) => normalizeCabin(s.data() as Cabin));
  }
  return cabins
    .map((c) => ({ ...c, ownerEmail: own.get(c.slug) || "" }))
    .sort((a, b) => a.name.nb.localeCompare(b.name.nb, "nb"));
}

/** All docs of a collection for the member's cabins (one query per cabin for owners). */
async function perCabin<T>(name: string): Promise<(T & { id: string })[]> {
  const ref = collection(db, name);
  const snaps = session.isAdmin
    ? [await getDocs(ref)]
    : await Promise.all([...(await owners()).keys()].map((slug) => getDocs(query(ref, where("cabinId", "==", slug)))));
  return snaps
    .flatMap((s) => s.docs.map((d) => ({ ...(d.data() as T), id: d.id })))
    .sort((a, b) => millis((b as { createdAt?: unknown }).createdAt as never) - millis((a as { createdAt?: unknown }).createdAt as never));
}

export const myBookings = () => perCabin<Omit<Booking, "id">>("bookings") as Promise<Booking[]>;
export const myOutbox = () => perCabin<Omit<OutboxMail, "id">>("outbox") as Promise<OutboxMail[]>;

export async function getBooking(id: string): Promise<Booking | null> {
  const snap = await getDoc(doc(db, "bookings", id));
  return snap.exists() ? { ...(snap.data() as Omit<Booking, "id">), id } : null;
}

/**
 * A cabin the member may manage (published or not), with its owner.
 * Cabins saved before the catalogue fields get category "", region "" and
 * geo null here, so the next save writes them (the rules require them).
 */
export async function getCabin(slug: string): Promise<OwnedCabin | null> {
  const [snap, owner] = await Promise.all([getDoc(doc(db, "cabins", slug)), getDoc(doc(db, "cabinOwners", slug))]);
  if (!snap.exists()) return null;
  return { ...normalizeCabin(snap.data() as Cabin), ownerEmail: owner.exists() ? (owner.data() as { ownerEmail: string }).ownerEmail : "" };
}

export const EMPTY_TERMS = (): Terms => {
  const blank = { cancellation: "", deposit: "", payment: "", houseRules: "" };
  return { version: 1, nb: { ...blank }, en: { ...blank } };
};

/**
 * Save every field of a cabin. Changed terms text bumps the terms version.
 * A new owner (admin only) is written to the private cabinOwners doc.
 */
export async function saveCabin(next: OwnedCabin, before: OwnedCabin): Promise<OwnedCabin> {
  const termsChanged = JSON.stringify([next.terms.nb, next.terms.en]) !== JSON.stringify([before.terms.nb, before.terms.en]);
  const terms = { ...next.terms, version: termsChanged ? before.terms.version + 1 : before.terms.version };
  const { updatedAt: _ignored, ownerEmail, ...rest } = next;
  // Always write the catalogue fields, also for cabins saved before them.
  const fields = normalizeCabin(rest);
  const batch = writeBatch(db);
  batch.set(doc(db, "cabins", next.slug), { ...fields, terms, updatedAt: serverTimestamp() });
  if (session.isAdmin && ownerEmail && ownerEmail !== before.ownerEmail) {
    batch.set(doc(db, "cabinOwners", next.slug), { ownerEmail });
  }
  await batch.commit();
  return { ...fields, terms, ownerEmail };
}

export async function createCabin(
  slug: string,
  nameNb: string,
  ownerEmail: string,
  catalog: { category: CategoryKey | ""; region: RegionKey | "" } = { category: "", region: "" },
) {
  const blank = { nb: "", en: "" };
  const batch = writeBatch(db);
  batch.set(doc(db, "cabinOwners", slug), { ownerEmail });
  batch.set(doc(db, "cabins", slug), {
    slug,
    published: false,
    name: { nb: nameNb, en: "" },
    location: { ...blank },
    summary: { ...blank },
    description: { ...blank },
    amenities: { ...blank },
    sleeps: null,
    bedrooms: null,
    bathrooms: null,
    areaM2: null,
    priceNight: null,
    cleaningFee: null,
    minNights: 1,
    terms: EMPTY_TERMS(),
    category: catalog.category,
    region: catalog.region,
    geo: null,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return true as const;
}

// ----- photos ----------------------------------------------------------------

export async function cabinPhotos(slug: string): Promise<Photo[]> {
  const snap = await getDocs(query(collection(db, "cabins", slug, "photos"), orderBy("sort")));
  return snap.docs.map((d) => ({ ...(d.data() as Omit<Photo, "id">), id: d.id }));
}

export async function addPhoto(slug: string, photo: Omit<Photo, "id">, full: { mime: string; data: string }) {
  const ref = doc(collection(db, "cabins", slug, "photos"));
  const batch = writeBatch(db);
  batch.set(ref, photo);
  batch.set(doc(db, "cabins", slug, "photoFull", ref.id), full);
  await batch.commit();
  return ref.id;
}

/*
 * Writes that return nothing useful return `true`, so callers can tell
 * success (true) from failure (attempt() gives undefined) without guessing.
 */

/** Save a photo's alt text and credit line (an empty credit is stored as ""). */
export async function updatePhotoText(slug: string, id: string, alt: Photo["alt"], credit: string) {
  await updateDoc(doc(db, "cabins", slug, "photos", id), { alt, credit });
  return true as const;
}

export async function swapPhotoOrder(slug: string, a: Photo, b: Photo) {
  const batch = writeBatch(db);
  batch.update(doc(db, "cabins", slug, "photos", a.id), { sort: b.sort });
  batch.update(doc(db, "cabins", slug, "photos", b.id), { sort: a.sort });
  await batch.commit();
  return true as const;
}

export async function deletePhoto(slug: string, id: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "cabins", slug, "photos", id));
  batch.delete(doc(db, "cabins", slug, "photoFull", id));
  await batch.commit();
  return true as const;
}

// ----- members (admin) -------------------------------------------------------

export type MemberRow = Member & { email: string };

export async function listMembers(): Promise<MemberRow[]> {
  const snap = await getDocs(collection(db, "members"));
  return snap.docs.map((d) => ({ ...(d.data() as Member), email: d.id })).sort((a, b) => a.email.localeCompare(b.email));
}

export async function inviteMember(email: string, name: string, role: Member["role"]) {
  await setDoc(doc(db, "members", email.trim().toLowerCase()), {
    role,
    name: name.trim(),
    invitedBy: session.email,
    createdAt: serverTimestamp(),
  });
  return true as const;
}

export async function setMemberRole(email: string, role: Member["role"]) {
  await updateDoc(doc(db, "members", email), { role });
  return true as const;
}

export async function removeMember(email: string) {
  await deleteDoc(doc(db, "members", email));
  return true as const;
}

/** Give cabins to another member (admin). One batch per 400 cabins; each write is checked by the rules. */
export async function reassignCabins(slugs: string[], ownerEmail: string) {
  for (let i = 0; i < slugs.length; i += 400) {
    const batch = writeBatch(db);
    for (const slug of slugs.slice(i, i + 400)) batch.set(doc(db, "cabinOwners", slug), { ownerEmail });
    await batch.commit();
  }
  return true as const;
}

// ----- site pages (admin) ----------------------------------------------------

export async function savePage(key: PageKey, page: Pick<SitePage, "title" | "lead" | "body">) {
  await setDoc(doc(db, "pages", key), { ...page, updatedAt: serverTimestamp() });
  return true as const;
}

export async function getPage(key: PageKey): Promise<SitePage | null> {
  const snap = await getDoc(doc(db, "pages", key));
  return snap.exists() ? (snap.data() as SitePage) : null;
}

// ----- the owner's bank account -------------------------------------------------

export async function getOwnerPayment(email: string): Promise<OwnerPayment | null> {
  if (!email) return null;
  const snap = await getDoc(doc(db, "ownerPayment", email));
  return snap.exists() ? (snap.data() as OwnerPayment) : null;
}

export async function saveOwnerPayment(email: string, payment: OwnerPayment) {
  await setDoc(doc(db, "ownerPayment", email), { ...payment });
  return true as const;
}

// ----- outbox ----------------------------------------------------------------

export async function queueMail(mail: Omit<OutboxMail, "id" | "createdAt" | "sentAt">) {
  await setDoc(doc(collection(db, "outbox")), { ...mail, createdAt: serverTimestamp(), sentAt: null });
  return true as const;
}

export async function markSent(id: string, sent: boolean) {
  await updateDoc(doc(db, "outbox", id), { sentAt: sent ? serverTimestamp() : null });
  return true as const;
}

export async function deleteMail(id: string) {
  await deleteDoc(doc(db, "outbox", id));
  return true as const;
}
