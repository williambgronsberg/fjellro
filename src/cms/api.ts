/*
 * CMS reads and writes. Owners see only their own cabins, bookings and
 * outbox; the admin sees everything. firestore.rules enforces this; the
 * queries below are shaped so the rules can prove them.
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
import { db } from "../lib/firebase.ts";
import type { Booking, Cabin, Member, OutboxMail, PageKey, Photo, SitePage, Terms } from "../lib/types.ts";
import { session } from "./session.ts";

const mine = (name: string) =>
  session.isAdmin ? collection(db, name) : query(collection(db, name), where("ownerEmail", "==", session.email));

export async function myCabins(): Promise<Cabin[]> {
  const snap = await getDocs(mine("cabins"));
  return snap.docs.map((d) => d.data() as Cabin).sort((a, b) => a.name.nb.localeCompare(b.name.nb, "nb"));
}

export async function myBookings(): Promise<Booking[]> {
  const snap = await getDocs(mine("bookings"));
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<Booking, "id">), id: d.id }))
    .sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
}

export async function myOutbox(): Promise<OutboxMail[]> {
  const snap = await getDocs(mine("outbox"));
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<OutboxMail, "id">), id: d.id }))
    .sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
}

export async function getBooking(id: string): Promise<Booking | null> {
  const snap = await getDoc(doc(db, "bookings", id));
  return snap.exists() ? { ...(snap.data() as Omit<Booking, "id">), id } : null;
}

/** A cabin the member may manage (published or not). */
export async function getCabin(slug: string): Promise<Cabin | null> {
  const snap = await getDoc(doc(db, "cabins", slug));
  return snap.exists() ? (snap.data() as Cabin) : null;
}

export const EMPTY_TERMS = (): Terms => {
  const blank = { cancellation: "", deposit: "", payment: "", houseRules: "" };
  return { version: 1, nb: { ...blank }, en: { ...blank } };
};

/** Save every field of a cabin. Changed terms text bumps the terms version. */
export async function saveCabin(next: Cabin, before: Cabin): Promise<Cabin> {
  const termsChanged = JSON.stringify([next.terms.nb, next.terms.en]) !== JSON.stringify([before.terms.nb, before.terms.en]);
  const terms = { ...next.terms, version: termsChanged ? before.terms.version + 1 : before.terms.version };
  const { updatedAt: _ignored, ...fields } = next;
  await setDoc(doc(db, "cabins", next.slug), { ...fields, terms, updatedAt: serverTimestamp() });
  return { ...fields, terms };
}

export async function createCabin(slug: string, nameNb: string, ownerEmail: string) {
  const blank = { nb: "", en: "" };
  await setDoc(doc(db, "cabins", slug), {
    slug,
    ownerEmail,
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
    updatedAt: serverTimestamp(),
  });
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

export async function updatePhotoAlt(slug: string, id: string, alt: Photo["alt"]) {
  await updateDoc(doc(db, "cabins", slug, "photos", id), { alt });
}

export async function swapPhotoOrder(slug: string, a: Photo, b: Photo) {
  const batch = writeBatch(db);
  batch.update(doc(db, "cabins", slug, "photos", a.id), { sort: b.sort });
  batch.update(doc(db, "cabins", slug, "photos", b.id), { sort: a.sort });
  await batch.commit();
}

export async function deletePhoto(slug: string, id: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "cabins", slug, "photos", id));
  batch.delete(doc(db, "cabins", slug, "photoFull", id));
  await batch.commit();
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
}

export async function removeMember(email: string) {
  await deleteDoc(doc(db, "members", email));
}

// ----- site pages (admin) ----------------------------------------------------

export async function savePage(key: PageKey, page: Pick<SitePage, "title" | "lead" | "body">) {
  await setDoc(doc(db, "pages", key), { ...page, updatedAt: serverTimestamp() });
}

export async function getPage(key: PageKey): Promise<SitePage | null> {
  const snap = await getDoc(doc(db, "pages", key));
  return snap.exists() ? (snap.data() as SitePage) : null;
}

// ----- outbox ----------------------------------------------------------------

export async function queueMail(mail: Omit<OutboxMail, "id" | "createdAt" | "sentAt">) {
  await setDoc(doc(collection(db, "outbox")), { ...mail, createdAt: serverTimestamp(), sentAt: null });
}

export async function markSent(id: string, sent: boolean) {
  await updateDoc(doc(db, "outbox", id), { sentAt: sent ? serverTimestamp() : null });
}

export async function deleteMail(id: string) {
  await deleteDoc(doc(db, "outbox", id));
}
