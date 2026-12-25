/*
 * Firestore Security Rules tests, against the local emulator.
 *   npm run test:rules
 * (starts the Firestore emulator, runs this file, stops it)
 *
 * The booking writes go through src/lib/bookings.ts, the same code the site
 * runs, so these tests exercise the real client path as well as the rules.
 */
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { BookingError, changeBooking, createBooking, setBlockedNights, updatePayInfo } from "../src/lib/bookings.ts";
import { HOLD_MS, availabilityId, claimSlots, slotKey, todayOslo, weekOf, weekStart, weeksForStay } from "../src/lib/core.ts";

const fs = { doc, collection, runTransaction, writeBatch, serverTimestamp, getDoc };
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");

const ADMIN = "admin@example.com";
const OWNER_A = "owner-a@example.com";
const OWNER_B = "owner-b@example.com";

let env;
const google = (email, extra = {}) => ({
  email,
  email_verified: true,
  firebase: { sign_in_provider: "google.com" },
  ...extra,
});
const ctx = {
  admin: () => env.authenticatedContext("uid-admin", google(ADMIN)).firestore(),
  ownerA: () => env.authenticatedContext("uid-a", google(OWNER_A)).firestore(),
  ownerB: () => env.authenticatedContext("uid-b", google(OWNER_B)).firestore(),
  stranger: () => env.authenticatedContext("uid-x", google("stranger@example.com")).firestore(),
  guest: () => env.unauthenticatedContext().firestore(),
};

const terms = (v = 1) => ({
  version: v,
  nb: { cancellation: "Gratis avbestilling inntil 14 dager før.", deposit: "", payment: "Vipps til eier.", houseRules: "Ingen røyking." },
  en: { cancellation: "Free cancellation up to 14 days before.", deposit: "", payment: "Vipps to the owner.", houseRules: "No smoking." },
});
// The owner isn't on the cabin doc (it's in cabinOwners/{slug}); the second
// argument only documents who owns the cabin in each test.
const cabinData = (slug, _owner, extra = {}) => ({
  slug,
  published: true,
  name: { nb: `Hytte ${slug}`, en: `Cabin ${slug}` },
  location: { nb: "Jotunheimen", en: "Jotunheimen" },
  summary: { nb: "", en: "" },
  description: { nb: "", en: "" },
  amenities: { nb: "", en: "" },
  sleeps: 6,
  bedrooms: 3,
  bathrooms: 1,
  areaM2: 90,
  priceNight: 1500,
  cleaningFee: 500,
  minNights: 2,
  terms: terms(1),
  category: "mountain",
  region: "jotunheimen",
  geo: { lat: 61.64, lng: 8.31 },
  updatedAt: serverTimestamp(),
  ...extra,
});

// A cabin object as the public page holds it (what createBooking needs).
const pageCabin = (slug, owner, extra = {}) => ({ ...cabinData(slug, owner, extra) });

const today = todayOslo();
// A Monday about two months ahead, so stays never start in the past.
const MONDAY = weekStart(weekOf(today) + 8);
const contact = { name: "Kari Nordmann", email: "kari@example.com", phone: "+47 900 00 000", message: "Hei!" };

/** Books through the site's code; returns the booking id (createBooking returns the status key). */
async function book(db, cabin, checkIn, checkOut, extra = {}) {
  const key = await createBooking(fs, db, { cabin, checkIn, checkOut, guests: 2, contact, lang: "nb", termsAccepted: true, ...extra });
  let id;
  await seed(async (d) => {
    id = (await getDocs(query(collection(d, "bookings"), where("statusKey", "==", key)))).docs[0].id;
  });
  return id;
}

/** The secret status key of a booking (read with the rules off). */
async function keyOf(id) {
  let key;
  await seed(async (d) => { key = (await getDoc(doc(d, "bookings", id))).data().statusKey; });
  return key;
}

const rid = () => Array.from({ length: 20 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");

async function seed(fn) {
  await env.withSecurityRulesDisabled(async (c) => fn(c.firestore()));
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-fjellro",
    firestore: { host, port: Number(port), rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
  });
});
after(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await seed(async (db) => {
    await setDoc(doc(db, "members", ADMIN), { role: "admin", name: "William", invitedBy: "", createdAt: Timestamp.now() });
    await setDoc(doc(db, "members", OWNER_A), { role: "owner", name: "Anne", invitedBy: ADMIN, createdAt: Timestamp.now() });
    await setDoc(doc(db, "members", OWNER_B), { role: "owner", name: "Bjørn", invitedBy: ADMIN, createdAt: Timestamp.now() });
    await setDoc(doc(db, "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A, { updatedAt: Timestamp.now() }));
    await setDoc(doc(db, "cabins", "hytte-b"), cabinData("hytte-b", OWNER_B, { updatedAt: Timestamp.now() }));
    await setDoc(doc(db, "cabins", "skjult"), cabinData("skjult", OWNER_A, { published: false, updatedAt: Timestamp.now() }));
    await setDoc(doc(db, "cabinOwners", "hytte-a"), { ownerEmail: OWNER_A });
    await setDoc(doc(db, "cabinOwners", "hytte-b"), { ownerEmail: OWNER_B });
    await setDoc(doc(db, "cabinOwners", "skjult"), { ownerEmail: OWNER_A });
    await setDoc(doc(db, "pages", "about"), { title: { nb: "Om", en: "About" }, lead: { nb: "", en: "" }, body: { nb: "", en: "" }, updatedAt: Timestamp.now() });
  });
});

const A = pageCabin("hytte-a", OWNER_A);

describe("members", () => {
  test("guests and strangers can't read members", async () => {
    await assertFails(getDoc(doc(ctx.guest(), "members", OWNER_A)));
    await assertFails(getDoc(doc(ctx.stranger(), "members", OWNER_A)));
    await assertFails(getDocs(collection(ctx.ownerA(), "members")));
  });
  test("an owner reads only their own member doc; the admin lists all", async () => {
    await assertSucceeds(getDoc(doc(ctx.ownerA(), "members", OWNER_A)));
    await assertFails(getDoc(doc(ctx.ownerA(), "members", OWNER_B)));
    const all = await assertSucceeds(getDocs(collection(ctx.admin(), "members")));
    assert.equal(all.size, 3);
  });
  test("only the admin invites and removes owners, and can't remove themself", async () => {
    const invite = { role: "owner", name: "", invitedBy: ADMIN, createdAt: serverTimestamp() };
    await assertFails(setDoc(doc(ctx.ownerA(), "members", "ny@example.com"), invite));
    await assertFails(setDoc(doc(ctx.ownerA(), "members", OWNER_A), { ...invite, role: "admin" }));
    await assertSucceeds(setDoc(doc(ctx.admin(), "members", "ny@example.com"), invite));
    await assertFails(setDoc(doc(ctx.admin(), "members", "Stor@Example.com"), invite));
    await assertFails(deleteDoc(doc(ctx.admin(), "members", ADMIN)));
    await assertSucceeds(deleteDoc(doc(ctx.admin(), "members", OWNER_B)));
  });
  test("tokens that aren't verified Google sign-ins get nothing", async () => {
    const unverified = env.authenticatedContext("uid-admin", google(ADMIN, { email_verified: false })).firestore();
    await assertFails(getDocs(collection(unverified, "members")));
    const password = env.authenticatedContext("uid-admin", { email: ADMIN, email_verified: true, firebase: { sign_in_provider: "password" } }).firestore();
    await assertFails(getDocs(collection(password, "members")));
  });
});

describe("cabins", () => {
  test("anyone reads published cabins; unpublished only by their owner and the admin", async () => {
    await assertSucceeds(getDoc(doc(ctx.guest(), "cabins", "hytte-a")));
    await assertSucceeds(getDocs(query(collection(ctx.guest(), "cabins"), where("published", "==", true))));
    await assertFails(getDocs(collection(ctx.guest(), "cabins")));
    await assertFails(getDoc(doc(ctx.guest(), "cabins", "skjult")));
    await assertFails(getDoc(doc(ctx.ownerB(), "cabins", "skjult")));
    await assertSucceeds(getDoc(doc(ctx.ownerA(), "cabins", "skjult")));
    await assertSucceeds(getDoc(doc(ctx.admin(), "cabins", "skjult")));
  });
  test("an owner edits their own cabin, never another owner's", async () => {
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A, { priceNight: 1800 })));
    await assertFails(setDoc(doc(ctx.ownerA(), "cabins", "hytte-b"), cabinData("hytte-b", OWNER_B, { priceNight: 1 })));
    await assertFails(updateDoc(doc(ctx.ownerA(), "cabins", "hytte-b"), { published: false, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(ctx.stranger(), "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A)));
    await assertFails(setDoc(doc(ctx.guest(), "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A)));
  });
  const newCabin = (db, slug, owner) => {
    const batch = writeBatch(db);
    batch.set(doc(db, "cabins", slug), cabinData(slug, owner));
    batch.set(doc(db, "cabinOwners", slug), { ownerEmail: owner });
    return batch.commit();
  };
  test("an owner can't hand their cabin to someone else or create cabins", async () => {
    await assertFails(setDoc(doc(ctx.ownerA(), "cabinOwners", "hytte-a"), { ownerEmail: OWNER_B }));
    await assertFails(newCabin(ctx.ownerA(), "ny-hytte", OWNER_A));
    await assertSucceeds(newCabin(ctx.admin(), "ny-hytte", OWNER_A));
    await assertSucceeds(setDoc(doc(ctx.admin(), "cabinOwners", "hytte-a"), { ownerEmail: OWNER_B }));
  });
  test("the admin can only assign invited owners, cabins need an owner, and slugs must be clean", async () => {
    await assertFails(newCabin(ctx.admin(), "ny-hytte", "ukjent@example.com"));
    await assertFails(setDoc(doc(ctx.admin(), "cabins", "ny-hytte"), cabinData("ny-hytte", OWNER_A)));
    await assertFails(newCabin(ctx.admin(), "Ny Hytte", OWNER_A));
    await assertFails(setDoc(doc(ctx.admin(), "cabinOwners", "finnes-ikke"), { ownerEmail: OWNER_A }));
  });
  test("a cabin is deleted only together with its owner doc", async () => {
    await assertFails(deleteDoc(doc(ctx.admin(), "cabins", "skjult")));
    await assertFails(deleteDoc(doc(ctx.admin(), "cabinOwners", "skjult")));
    await assertFails(deleteDoc(doc(ctx.ownerA(), "cabins", "skjult")));
    const both = (db) => { const b = writeBatch(db); b.delete(doc(db, "cabins", "skjult")); b.delete(doc(db, "cabinOwners", "skjult")); return b.commit(); };
    await assertFails(both(ctx.ownerA()));
    await assertSucceeds(both(ctx.admin()));
  });
  test("an owner's email is private: not on the cabin, and its owner doc is readable only by them and the admin", async () => {
    const pub = (await getDoc(doc(ctx.guest(), "cabins", "hytte-a"))).data();
    assert.equal("ownerEmail" in pub, false);
    await assertFails(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a"), { ...cabinData("hytte-a", OWNER_A), ownerEmail: OWNER_A }));
    await assertFails(getDoc(doc(ctx.guest(), "cabinOwners", "hytte-a")));
    await assertFails(getDoc(doc(ctx.stranger(), "cabinOwners", "hytte-a")));
    await assertFails(getDoc(doc(ctx.ownerB(), "cabinOwners", "hytte-a")));
    await assertFails(getDocs(collection(ctx.guest(), "cabinOwners")));
    await assertFails(getDocs(collection(ctx.ownerA(), "cabinOwners")));
    const own = await assertSucceeds(getDoc(doc(ctx.ownerA(), "cabinOwners", "hytte-a")));
    assert.equal(own.data().ownerEmail, OWNER_A);
    const mine = await assertSucceeds(getDocs(query(collection(ctx.ownerA(), "cabinOwners"), where("ownerEmail", "==", OWNER_A))));
    assert.deepEqual(mine.docs.map((d) => d.id).sort(), ["hytte-a", "skjult"]);
    await assertSucceeds(getDoc(doc(ctx.admin(), "cabinOwners", "hytte-a")));
    assert.equal((await assertSucceeds(getDocs(collection(ctx.admin(), "cabinOwners")))).size, 3);
  });
  test("cabin fields are validated", async () => {
    const write = (extra) => setDoc(doc(ctx.ownerA(), "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A, extra));
    await assertFails(write({ extra: "x" }));
    await assertFails(write({ name: { nb: "", en: "" } }));
    await assertFails(write({ name: { nb: "x".repeat(121), en: "" } }));
    await assertFails(write({ priceNight: -5 }));
    await assertFails(write({ priceNight: 1500.5 }));
    await assertFails(write({ minNights: 0 }));
    await assertFails(write({ sleeps: 99 }));
    await assertFails(write({ description: { nb: "x", en: "y", de: "z" } }));
    await assertFails(write({ updatedAt: Timestamp.fromMillis(0) }));
  });
  test("changing the terms text needs a new terms version", async () => {
    const changed = terms(1);
    changed.nb.cancellation = "Ingen refusjon.";
    await assertFails(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A, { terms: changed })));
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A, { terms: { ...changed, version: 2 } })));
  });
  test("catalogue fields: category, region and map position", async () => {
    const write = (extra) => setDoc(doc(ctx.ownerA(), "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A, extra));
    await assertSucceeds(write({ category: "coast", region: "lofoten", geo: { lat: 68.23, lng: 13.6 } }));
    await assertSucceeds(write({ category: "", region: "", geo: null }));
    await assertSucceeds(write({ geo: { lat: 70, lng: 25 } }));
    await assertFails(write({ category: "castle" }));
    await assertFails(write({ category: null }));
    await assertFails(write({ region: "stockholm" }));
    await assertFails(write({ region: 3 }));
    await assertFails(write({ geo: { lat: 55.7, lng: 12.6 } })); // Copenhagen
    await assertFails(write({ geo: { lat: 61.6, lng: 3.5 } })); // in the North Sea, west of the box
    await assertFails(write({ geo: { lat: 61.6, lng: 8.3, alt: 1200 } }));
    await assertFails(write({ geo: { lat: 61.6 } }));
    await assertFails(write({ geo: { lat: "61.6", lng: "8.3" } }));
    await assertFails(write({ geo: "61.6,8.3" }));
    // The new fields are required on every write, like the others.
    const { category, region, geo, ...legacy } = cabinData("hytte-a", OWNER_A);
    await assertFails(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a"), legacy));
  });
  test("cabins saved before the catalogue fields stay readable, bookable and editable", async () => {
    const { category, region, geo, ...legacy } = cabinData("gammel", OWNER_A, { updatedAt: Timestamp.now() });
    await seed(async (db) => {
      await setDoc(doc(db, "cabins", "gammel"), legacy);
      await setDoc(doc(db, "cabinOwners", "gammel"), { ownerEmail: OWNER_A });
    });
    await assertSucceeds(getDoc(doc(ctx.guest(), "cabins", "gammel")));
    await assertSucceeds(getDocs(query(collection(ctx.guest(), "cabins"), where("published", "==", true))));
    await book(ctx.guest(), pageCabin("gammel", OWNER_A), MONDAY, MONDAY + 3);
    // The CMS writes the full doc, so the first save adds the fields.
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "cabins", "gammel"), cabinData("gammel", OWNER_A, { category: "", region: "", geo: null })));
  });
  test("photo credit is optional and short", async () => {
    const photo = { mime: "image/webp", thumb: "AAAA", width: 1600, height: 1000, alt: { nb: "Stue", en: "Living room" }, sort: 0 };
    const put = (id, extra) => setDoc(doc(ctx.ownerA(), "cabins", "hytte-a", "photos", id), { ...photo, ...extra });
    await assertSucceeds(put("c1", { credit: "Foto: Kari Nordmann, CC BY 4.0" }));
    await assertSucceeds(put("c2", { credit: "" }));
    await assertSucceeds(put("c3", { credit: "x".repeat(300) }));
    await assertFails(put("c4", { credit: "x".repeat(301) }));
    await assertFails(put("c5", { credit: 42 }));
    await assertFails(put("c6", { photographer: "Kari" }));
  });
  test("photos: owners write to their own cabins only", async () => {
    const photo = { mime: "image/webp", thumb: "AAAA", width: 1600, height: 1000, alt: { nb: "Stue", en: "Living room" }, sort: 0 };
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a", "photos", "p1"), photo));
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a", "photoFull", "p1"), { mime: "image/webp", data: "AAAA" }));
    await assertFails(setDoc(doc(ctx.ownerA(), "cabins", "hytte-b", "photos", "p1"), photo));
    await assertFails(setDoc(doc(ctx.guest(), "cabins", "hytte-a", "photos", "p2"), photo));
    await assertFails(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a", "photos", "p3"), { ...photo, mime: "image/svg+xml" }));
    await assertFails(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a", "photoFull", "p4"), { mime: "image/webp", data: "x".repeat(950001) }));
    await assertSucceeds(getDoc(doc(ctx.guest(), "cabins", "hytte-a", "photos", "p1")));
    await assertSucceeds(getDoc(doc(ctx.guest(), "cabins", "hytte-a", "photoFull", "p1")));
    // Full-size photos are fetched one by one, never listed (quota abuse).
    await assertFails(getDocs(collection(ctx.guest(), "cabins", "hytte-a", "photoFull")));
  });
  test("photos of an unpublished cabin are private until it is published", async () => {
    const photo = { mime: "image/webp", thumb: "AAAA", width: 1600, height: 1000, alt: { nb: "", en: "" }, sort: 0 };
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "cabins", "skjult", "photos", "p1"), photo));
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "cabins", "skjult", "photoFull", "p1"), { mime: "image/webp", data: "AAAA" }));
    await assertFails(getDoc(doc(ctx.guest(), "cabins", "skjult", "photos", "p1")));
    await assertFails(getDocs(collection(ctx.guest(), "cabins", "skjult", "photos")));
    await assertFails(getDoc(doc(ctx.guest(), "cabins", "skjult", "photoFull", "p1")));
    await assertFails(getDoc(doc(ctx.ownerB(), "cabins", "skjult", "photos", "p1")));
    await assertSucceeds(getDoc(doc(ctx.ownerA(), "cabins", "skjult", "photos", "p1")));
    await assertSucceeds(getDocs(collection(ctx.ownerA(), "cabins", "skjult", "photos")));
  });
  test("removing an owner ends their access at once", async () => {
    await assertSucceeds(deleteDoc(doc(ctx.admin(), "members", OWNER_B)));
    await assertFails(setDoc(doc(ctx.ownerB(), "cabins", "hytte-b"), cabinData("hytte-b", OWNER_B)));
  });
});

describe("pages", () => {
  const page = { title: { nb: "Om oss", en: "About us" }, lead: { nb: "", en: "" }, body: { nb: "Tekst", en: "Text" }, updatedAt: serverTimestamp() };
  test("public read, admin-only write, known pages only", async () => {
    await assertSucceeds(getDoc(doc(ctx.guest(), "pages", "about")));
    await assertFails(setDoc(doc(ctx.ownerA(), "pages", "about"), page));
    await assertFails(setDoc(doc(ctx.guest(), "pages", "about"), page));
    await assertSucceeds(setDoc(doc(ctx.admin(), "pages", "about"), page));
    await assertFails(setDoc(doc(ctx.admin(), "pages", "random"), page));
  });
});

describe("guest bookings", () => {
  test("a guest books; the booking is private, its status is readable by id only", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    await assertFails(getDoc(doc(ctx.guest(), "bookings", id)));
    await assertFails(getDoc(doc(ctx.ownerB(), "bookings", id)));
    await assertFails(getDoc(doc(ctx.stranger(), "bookings", id)));
    const key = await keyOf(id);
    assert.notEqual(key, id);
    assert.ok(key.length >= 24);
    const status = await assertSucceeds(getDoc(doc(ctx.guest(), "bookingStatus", key)));
    // The booking id is public (in availability docs); it must not open the status.
    assert.equal((await getDoc(doc(ctx.guest(), "bookingStatus", id))).exists(), false);
    assert.equal(status.data().status, "pending");
    assert.equal(status.data().total, 3 * 1500 + 500);
    assert.equal("email" in status.data(), false);
    await assertFails(getDocs(collection(ctx.guest(), "bookingStatus")));
    const mine = await assertSucceeds(getDoc(doc(ctx.ownerA(), "bookings", id)));
    assert.equal(mine.data().email, "kari@example.com");
    assert.deepEqual(mine.data().terms, terms(1));
    await assertSucceeds(getDoc(doc(ctx.admin(), "bookings", id)));
  });

  test("overlapping stays are refused; back-to-back stays are fine", async () => {
    await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    await assert.rejects(book(ctx.guest(), A, MONDAY + 2, MONDAY + 5), (e) => e instanceof BookingError && e.code === "unavailable");
    await assert.rejects(book(ctx.guest(), A, MONDAY - 1, MONDAY + 4), (e) => e.code === "unavailable");
    await book(ctx.guest(), A, MONDAY + 3, MONDAY + 5);
    await book(ctx.guest(), A, MONDAY - 2, MONDAY);
    // a different cabin on the same dates is unaffected
    await book(ctx.guest(), pageCabin("hytte-b", OWNER_B), MONDAY, MONDAY + 3);
  });

  test("concurrent requests for the same nights: exactly one wins", async () => {
    const attempts = Array.from({ length: 8 }, (_, i) =>
      book(ctx.guest(), A, MONDAY + 7, MONDAY + 10, { contact: { ...contact, name: `Gjest ${i}` } })
    );
    const results = await Promise.allSettled(attempts);
    const won = results.filter((r) => r.status === "fulfilled");
    assert.equal(won.length, 1, JSON.stringify(results.map((r) => r.status === "fulfilled" ? "ok" : r.reason?.code)));
    for (const r of results) if (r.status === "rejected") assert.equal(r.reason.code, "unavailable");
  });

  test("concurrent overlapping (not identical) stays: no night is sold twice", async () => {
    const ranges = [[0, 3], [2, 5], [4, 7], [1, 6], [5, 8], [0, 8], [3, 4]];
    const base = MONDAY + 14;
    const results = await Promise.allSettled(ranges.map(([a, b]) => book(ctx.guest(), A, base + a, base + b)));
    const won = ranges.filter((_, i) => results[i].status === "fulfilled");
    assert.ok(won.length >= 1);
    const nights = won.flatMap(([a, b]) => Array.from({ length: b - a }, (_, k) => a + k));
    assert.equal(new Set(nights).size, nights.length, `nights sold twice: ${JSON.stringify(won)}`);
  });

  test("a 28-night stay across 5 weeks works (rules access limits)", async () => {
    const sunday = MONDAY + 6;
    assert.equal(weeksForStay(sunday, sunday + 28).length, 5);
    const id = await book(ctx.guest(), A, sunday, sunday + 28);
    const b = (await getDoc(doc(ctx.ownerA(), "bookings", id))).data();
    await changeBooking(fs, ctx.ownerA(), { id, ...b }, "confirm");
  });

  test("stay rules: dates, length, guests, price and terms", async () => {
    const g = ctx.guest();
    await assert.rejects(book(g, A, today - 1, today + 2), (e) => e.code === "pastDate");
    await assert.rejects(book(g, A, MONDAY, MONDAY + 1), (e) => e.code === "minNights");
    await assert.rejects(book(g, A, MONDAY, MONDAY + 29), (e) => e.code === "tooManyNights");
    await assert.rejects(book(g, A, MONDAY, MONDAY + 3, { guests: 7 }), (e) => e.code === "tooManyGuests");
    await assert.rejects(book(g, A, MONDAY, MONDAY + 3, { termsAccepted: false }), (e) => e.code === "terms");
    // the client checks are only a courtesy: a page with stale data is refused by the rules,
    // and createBooking then re-reads the cabin to tell the guest why
    await assert.rejects(book(g, { ...A, priceNight: 10 }, MONDAY, MONDAY + 3), (e) => e.code === "changed");
    await assert.rejects(book(g, { ...A, minNights: 1 }, MONDAY, MONDAY + 1), (e) => e.code === "changed");
    await assert.rejects(book(g, { ...A, sleeps: 30 }, MONDAY, MONDAY + 3, { guests: 20 }), (e) => e.code === "changed");
    await assert.rejects(book(g, { ...A, terms: terms(2) }, MONDAY, MONDAY + 3), (e) => e.code === "changed");
    await assert.rejects(book(g, pageCabin("skjult", OWNER_A), MONDAY, MONDAY + 3), (e) => e.code === "unpublished");
  });
  test("a refusal because the nights were just taken says so, and carries the fresh cabin", async () => {
    await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    // a page that still thinks the nights are free: the transaction reads the week docs, so fake an empty read
    const stale = { ...fs, runTransaction: (db, fn) => fs.runTransaction(db, async (tx) => fn({ ...tx, get: async (ref) => ({ exists: () => false, data: () => null }), set: (r, d) => tx.set(r, d), update: (r, d) => tx.update(r, d) })) };
    await assert.rejects(
      createBooking(stale, ctx.guest(), { cabin: A, checkIn: MONDAY, checkOut: MONDAY + 3, guests: 2, contact, lang: "nb", termsAccepted: true }),
      (e) => e.code === "unavailable" && e.cabin?.slug === "hytte-a",
    );
  });
});

describe("tampered guest writes (bypassing the site's code)", () => {
  // Build the raw writes createBooking would make, then break one thing.
  function rawBooking(id, checkIn, checkOut, extra = {}) {
    return {
      cabinId: "hytte-a", checkIn, checkOut, nights: checkOut - checkIn, guests: 2,
      name: "Kari", email: "kari@example.com", phone: "", message: "", lang: "nb",
      status: "pending", payment: "unpaid", priceNight: 1500, cleaningFee: 500,
      total: (checkOut - checkIn) * 1500 + 500, terms: terms(1), termsAccepted: true, ownerNote: "",
      statusKey: "k" + id + "statuskey", createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
    };
  }
  const statusOf = (id, b) => ({ bookingId: id, createdAt: serverTimestamp(), cabinId: b.cabinId, checkIn: b.checkIn, checkOut: b.checkOut, guests: b.guests, status: b.status, payment: b.payment, total: b.total, lang: b.lang, updatedAt: serverTimestamp() });
  async function rawWrite(db, { id = rid(), checkIn, checkOut, booking = {}, weeks, slotsFor, status = true, statusExtra = {} }) {
    const batch = writeBatch(db);
    const b = rawBooking(id, checkIn, checkOut, booking);
    batch.set(doc(db, "bookings", id), b);
    if (status) batch.set(doc(db, "bookingStatus", b.statusKey), { ...statusOf(id, b), ...statusExtra });
    for (const w of weeks ?? weeksForStay(checkIn, checkOut)) {
      batch.set(doc(db, "availability", availabilityId("hytte-a", w)), {
        cabinId: "hytte-a", week: w, lastBooking: id, lastConfirm: "",
        slots: slotsFor ? slotsFor(w, id) : claimSlots({}, w, checkIn, checkOut, id, serverTimestamp()),
      });
    }
    return batch.commit();
  }

  test("the honest raw write succeeds (control)", async () => {
    await assertSucceeds(rawWrite(ctx.guest(), { checkIn: MONDAY, checkOut: MONDAY + 3 }));
  });
  test("the Oslo date of today is accepted by the rules; two days ago is not", async () => {
    // today is todayOslo(): the rules' own day lags it by at most an hour in summer, never leads it
    await assertSucceeds(rawWrite(ctx.guest(), { checkIn: today, checkOut: today + 2 }));
    await assertFails(rawWrite(ctx.guest(), { checkIn: today - 2, checkOut: today }));
  });
  test("wrong price, extra fields, status or payment", async () => {
    const g = ctx.guest();
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { total: 1 } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { priceNight: 1, total: 503 } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { status: "confirmed" } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { payment: "paid" } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { admin: true } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { nights: 1 } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { createdAt: Timestamp.fromMillis(Date.now() - HOLD_MS * 2) } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { email: "not-an-email" } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { email: "a@example.com,b@example.com" } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { email: "a@example.com;b@example.com" } }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, booking: { message: "x".repeat(2001) } }));
  });
  test("a booking must claim every week its stay spans", async () => {
    const sunday = MONDAY + 6; // Sunday -> Wednesday spans two weeks
    const [w1] = weeksForStay(sunday, sunday + 3);
    await assertFails(rawWrite(ctx.guest(), { checkIn: sunday, checkOut: sunday + 3, weeks: [w1] }));
  });
  test("a booking must claim every night inside a week it writes", async () => {
    await assertFails(rawWrite(ctx.guest(), {
      checkIn: MONDAY, checkOut: MONDAY + 4,
      slotsFor: (w, id) => claimSlots({}, w, MONDAY, MONDAY + 2, id, serverTimestamp()),
    }));
  });
  test("a guest can't claim nights outside their stay, or overwrite another booking", async () => {
    await assertFails(rawWrite(ctx.guest(), {
      checkIn: MONDAY, checkOut: MONDAY + 2,
      slotsFor: (w, id) => claimSlots({}, w, MONDAY, MONDAY + 5, id, serverTimestamp()),
    }));
    await book(ctx.guest(), A, MONDAY + 2, MONDAY + 4);
    // skip the client-side check and overwrite the existing hold
    await assertFails(rawWrite(ctx.guest(), { checkIn: MONDAY, checkOut: MONDAY + 3 }));
  });
  test("a guest can't erase or edit other nights in a week doc", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 2);
    await assertFails(rawWrite(ctx.guest(), {
      checkIn: MONDAY + 4, checkOut: MONDAY + 6,
      slotsFor: (w, nid) => claimSlots({}, w, MONDAY + 4, MONDAY + 6, nid, serverTimestamp()), // drops the first booking's slots
    }));
    const snap = await getDoc(doc(ctx.guest(), "availability", availabilityId("hytte-a", weekOf(MONDAY))));
    assert.equal(snap.data().slots[slotKey(MONDAY)].b, id);
  });
  test("week docs without a matching new booking, or a status without a booking", async () => {
    const g = ctx.guest();
    const w = weekOf(MONDAY);
    await assertFails(setDoc(doc(g, "availability", availabilityId("hytte-a", w)), {
      cabinId: "hytte-a", week: w, lastBooking: "nope", lastConfirm: "",
      slots: claimSlots({}, w, MONDAY, MONDAY + 3, "nope", serverTimestamp()),
    }));
    await assertFails(setDoc(doc(g, "bookingStatus", "fakefakefakefakefakefake"), { bookingId: rid(), createdAt: serverTimestamp(), cabinId: "hytte-a", checkIn: MONDAY, checkOut: MONDAY + 3, guests: 2, status: "confirmed", payment: "paid", total: 0, lang: "nb", updatedAt: serverTimestamp() }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, status: false }));
    await assertFails(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3, statusExtra: { status: "confirmed" } }));
  });
  test("a new booking can't carry payment details", async () => {
    await assertFails(rawWrite(ctx.guest(), { checkIn: MONDAY, checkOut: MONDAY + 3, statusExtra: { pay: { account: "12345678903", holder: "Svindler", dueDay: null } } }));
  });
  test("booking ids must look like auto-ids (no 'owner', no odd characters)", async () => {
    const g = ctx.guest();
    await assertFails(rawWrite(g, { id: "owner", checkIn: MONDAY, checkOut: MONDAY + 3 }));
    await assertFails(rawWrite(g, { id: "ab", checkIn: MONDAY, checkOut: MONDAY + 3 }));
    await assertSucceeds(rawWrite(g, { checkIn: MONDAY, checkOut: MONDAY + 3 }));
  });
  test("a new booking can't borrow or overwrite another booking's status key", async () => {
    const g = ctx.guest();
    const first = await book(g, A, MONDAY, MONDAY + 2);
    const key = await keyOf(first);
    // Reuse the key without writing a status doc: the status doc must be new.
    await assertFails(rawWrite(g, { checkIn: MONDAY + 7, checkOut: MONDAY + 9, booking: { statusKey: key }, status: false }));
    // Reuse it and overwrite the victim's status doc.
    await assertFails(rawWrite(g, { checkIn: MONDAY + 7, checkOut: MONDAY + 9, booking: { statusKey: key } }));
    // A short or guessable key is refused.
    await assertFails(rawWrite(g, { checkIn: MONDAY + 7, checkOut: MONDAY + 9, booking: { statusKey: "short" } }));
    assert.equal((await getDoc(doc(g, "bookingStatus", key))).data().bookingId, first);
  });
  test("a guest can't change a booking afterwards", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    await assertFails(updateDoc(doc(ctx.guest(), "bookings", id), { status: "cancelled", updatedAt: serverTimestamp() }));
    const key = await keyOf(id);
    await assertFails(updateDoc(doc(ctx.guest(), "bookingStatus", key), { status: "confirmed", updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(ctx.guest(), "bookingStatus", key)));
    await assertFails(deleteDoc(doc(ctx.guest(), "availability", availabilityId("hytte-a", weekOf(MONDAY)))));
  });
});

describe("holds expire after 72 hours", () => {
  async function seedOldHold(id, checkIn, checkOut) {
    const old = Timestamp.fromMillis(Date.now() - HOLD_MS - 60000);
    await seed(async (db) => {
      const b = {
        cabinId: "hytte-a", checkIn, checkOut, nights: checkOut - checkIn, guests: 2,
        name: "Ola", email: "ola@example.com", phone: "", message: "", lang: "nb", status: "pending", payment: "unpaid",
        priceNight: 1500, cleaningFee: 500, total: (checkOut - checkIn) * 1500 + 500, terms: terms(1), termsAccepted: true,
        ownerNote: "", statusKey: id + "oldholdkey", createdAt: old, updatedAt: old,
      };
      await setDoc(doc(db, "bookings", id), b);
      await setDoc(doc(db, "bookingStatus", b.statusKey), { bookingId: id, createdAt: old, cabinId: "hytte-a", checkIn, checkOut, guests: 2, status: "pending", payment: "unpaid", total: b.total, lang: "nb", updatedAt: old });
      for (const w of weeksForStay(checkIn, checkOut)) {
        await setDoc(doc(db, "availability", availabilityId("hytte-a", w)), { cabinId: "hytte-a", week: w, lastBooking: id, lastConfirm: "", slots: claimSlots({}, w, checkIn, checkOut, id, old) });
      }
    });
  }
  test("an expired hold frees its nights; the owner can no longer confirm it", async () => {
    await seedOldHold("gammelholdgammelhold", MONDAY, MONDAY + 3);
    await book(ctx.guest(), A, MONDAY + 1, MONDAY + 3);
    const b = (await getDoc(doc(ctx.ownerA(), "bookings", "gammelholdgammelhold"))).data();
    await assert.rejects(changeBooking(fs, ctx.ownerA(), { id: "gammelholdgammelhold", ...b }, "confirm"));
    await changeBooking(fs, ctx.ownerA(), { id: "gammelholdgammelhold", ...b }, "decline");
  });
});

describe("owners manage bookings", () => {
  test("confirm, mark paid, cancel: then the nights are free again", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    const read = async () => ({ id, ...(await getDoc(doc(ctx.ownerA(), "bookings", id))).data() });
    await changeBooking(fs, ctx.ownerA(), await read(), "confirm", { note: "Velkommen!" });
    let b = await read();
    assert.equal(b.status, "confirmed");
    assert.equal(b.ownerNote, "Velkommen!");
    const week = (await getDoc(doc(ctx.guest(), "availability", availabilityId("hytte-a", weekOf(MONDAY))))).data();
    assert.equal(week.slots[slotKey(MONDAY)].s, "confirmed");
    assert.equal((await getDoc(doc(ctx.guest(), "bookingStatus", await keyOf(id)))).data().status, "confirmed");
    await changeBooking(fs, ctx.ownerA(), b, "markPaid");
    b = await read();
    assert.equal(b.payment, "paid");
    await assert.rejects(book(ctx.guest(), A, MONDAY, MONDAY + 3), (e) => e.code === "unavailable");
    await changeBooking(fs, ctx.ownerA(), b, "cancel");
    assert.equal((await getDoc(doc(ctx.guest(), "bookingStatus", await keyOf(id)))).data().status, "cancelled");
    await book(ctx.guest(), A, MONDAY, MONDAY + 3);
  });
  test("decline releases the nights", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    const b = { id, ...(await getDoc(doc(ctx.ownerA(), "bookings", id))).data() };
    await changeBooking(fs, ctx.ownerA(), b, "decline");
    await book(ctx.guest(), A, MONDAY, MONDAY + 3);
  });
  test("owners see and manage only their own cabins' bookings", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    const b = { id, ...(await getDoc(doc(ctx.ownerA(), "bookings", id))).data() };
    await assertSucceeds(getDocs(query(collection(ctx.ownerA(), "bookings"), where("cabinId", "==", "hytte-a"))));
    await assertFails(getDocs(query(collection(ctx.ownerB(), "bookings"), where("cabinId", "==", "hytte-a"))));
    await assertSucceeds(getDocs(query(collection(ctx.ownerB(), "bookings"), where("cabinId", "==", "hytte-b"))));
    await assertFails(getDocs(collection(ctx.ownerB(), "bookings")));
    await assert.rejects(changeBooking(fs, ctx.ownerB(), b, "confirm"));
    await assert.rejects(changeBooking(fs, ctx.ownerB(), b, "decline"));
    await assert.rejects(changeBooking(fs, ctx.stranger(), b, "decline"));
    await changeBooking(fs, ctx.admin(), b, "confirm");
  });
  test("illegal changes: skipping the week docs, wrong transitions, paid before confirmed, editing guest data", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    const owner = ctx.ownerA();
    const ref = doc(owner, "bookings", id);
    const b = { id, ...(await getDoc(ref)).data() };
    // confirm without marking the slots confirmed (would let the hold expire into a double booking)
    const batch = writeBatch(owner);
    batch.update(ref, { status: "confirmed", updatedAt: serverTimestamp() });
    batch.set(doc(owner, "bookingStatus", b.statusKey), { bookingId: id, createdAt: b.createdAt, cabinId: b.cabinId, checkIn: b.checkIn, checkOut: b.checkOut, guests: b.guests, status: "confirmed", payment: b.payment, total: b.total, lang: b.lang, updatedAt: serverTimestamp() });
    await assertFails(batch.commit());
    await assert.rejects(changeBooking(fs, ctx.ownerA(), b, "markPaid"));
    await assert.rejects(changeBooking(fs, ctx.ownerA(), b, "cancel"));
    await assertFails(updateDoc(ref, { total: 1, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { email: "x@example.com", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { cabinId: "hytte-b", updatedAt: serverTimestamp() }));
    await changeBooking(fs, ctx.ownerA(), b, "decline");
    await assert.rejects(changeBooking(fs, ctx.ownerA(), { ...b, status: "declined" }, "confirm"));
  });
});

describe("payment details", () => {
  const PAY = { account: "12345678903", holder: "Anne Eier", days: 7 };
  const INFO = { account: PAY.account, holder: PAY.holder, dueDay: MONDAY - 1 };
  test("only the owner writes their account; only they and the admin read it", async () => {
    const at = (db, who = OWNER_A) => doc(db, "ownerPayment", who);
    await assertSucceeds(setDoc(at(ctx.ownerA()), PAY));
    await assertSucceeds(setDoc(at(ctx.ownerA()), { ...PAY, days: null }));
    await assertSucceeds(getDoc(at(ctx.ownerA())));
    await assertSucceeds(getDoc(at(ctx.admin())));
    for (const db of [ctx.guest(), ctx.stranger(), ctx.ownerB()]) {
      await assertFails(getDoc(at(db)));
      await assertFails(setDoc(at(db), PAY));
    }
    await assertFails(setDoc(at(ctx.admin()), PAY));
    await assertFails(getDocs(collection(ctx.admin(), "ownerPayment")));
    for (const bad of [{ account: "1234" }, { account: "1234 56 78903" }, { holder: "" }, { days: 0 }, { days: 61 }, { extra: 1 }])
      await assertFails(setDoc(at(ctx.ownerA()), { ...PAY, ...bad }));
  });
  test("the guest sees the account after confirmation, still after markPaid, and not after cancelling", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    const read = async () => ({ id, ...(await getDoc(doc(ctx.ownerA(), "bookings", id))).data() });
    const status = async () => (await getDoc(doc(ctx.guest(), "bookingStatus", await keyOf(id)))).data();
    assert.equal((await status()).pay, undefined);
    await changeBooking(fs, ctx.ownerA(), await read(), "confirm", { pay: INFO });
    assert.deepEqual((await status()).pay, INFO);
    await assert.rejects(updatePayInfo(fs, ctx.ownerB(), await read(), INFO));
    await updatePayInfo(fs, ctx.ownerA(), await read(), { ...INFO, holder: "Anne B. Eier" });
    assert.equal((await status()).pay.holder, "Anne B. Eier");
    await changeBooking(fs, ctx.ownerA(), await read(), "markPaid");
    assert.equal((await status()).pay.holder, "Anne B. Eier");
    await changeBooking(fs, ctx.ownerA(), await read(), "cancel");
    assert.equal((await status()).pay, undefined);
  });
  test("nobody can put payment details on a booking before it is confirmed, and a guest never can", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    const b = { id, ...(await getDoc(doc(ctx.ownerA(), "bookings", id))).data() };
    await assert.rejects(updatePayInfo(fs, ctx.ownerA(), b, INFO));
    const { pay: _none, ...plain } = (await getDoc(doc(ctx.guest(), "bookingStatus", b.statusKey))).data();
    await assertFails(setDoc(doc(ctx.guest(), "bookingStatus", b.statusKey), { ...plain, pay: INFO }));
    await assert.rejects(changeBooking(fs, ctx.ownerA(), b, "confirm", { pay: { ...INFO, account: "123" } }));
  });
});

describe("owner-blocked nights", () => {
  test("blocked nights can't be booked; only the cabin's owner can block them", async () => {
    const n = await setBlockedNights(fs, ctx.ownerA(), "hytte-a", [MONDAY + 1, MONDAY + 2], true);
    assert.equal(n, 2);
    await assert.rejects(book(ctx.guest(), A, MONDAY, MONDAY + 3), (e) => e.code === "unavailable");
    await assert.rejects(setBlockedNights(fs, ctx.ownerB(), "hytte-a", [MONDAY + 4], true));
    await assert.rejects(setBlockedNights(fs, ctx.guest(), "hytte-a", [MONDAY + 4], true));
    await setBlockedNights(fs, ctx.ownerA(), "hytte-a", [MONDAY + 1, MONDAY + 2], false);
    await book(ctx.guest(), A, MONDAY, MONDAY + 3);
  });
  test("blocking leaves guest bookings alone", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    const n = await setBlockedNights(fs, ctx.ownerA(), "hytte-a", [MONDAY + 1, MONDAY + 5], true);
    assert.equal(n, 1);
    const week = (await getDoc(doc(ctx.guest(), "availability", availabilityId("hytte-a", weekOf(MONDAY))))).data();
    assert.equal(week.slots[slotKey(MONDAY + 1)].b, id);
  });
});

describe("outbox", () => {
  const mail = (cabinId) => ({ cabinId, to: "kari@example.com", subject: "Bekreftet", body: "Hei Kari", bookingId: "x", lang: "nb", createdAt: serverTimestamp(), sentAt: null });
  test("owners write and read only their own outbox", async () => {
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "outbox", "m1"), mail("hytte-a")));
    await assertFails(setDoc(doc(ctx.ownerA(), "outbox", "m2"), mail("hytte-b")));
    await assertFails(setDoc(doc(ctx.guest(), "outbox", "m3"), mail("hytte-a")));
    await assertSucceeds(getDocs(query(collection(ctx.ownerA(), "outbox"), where("cabinId", "==", "hytte-a"))));
    await assertFails(getDocs(query(collection(ctx.ownerB(), "outbox"), where("cabinId", "==", "hytte-a"))));
    await assertSucceeds(getDoc(doc(ctx.ownerA(), "outbox", "m1")));
    await assertFails(getDoc(doc(ctx.ownerB(), "outbox", "m1")));
    await assertSucceeds(getDoc(doc(ctx.admin(), "outbox", "m1")));
    await assertSucceeds(updateDoc(doc(ctx.ownerA(), "outbox", "m1"), { sentAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(ctx.ownerA(), "outbox", "m1"), { to: "evil@example.com" }));
  });
});

describe("a cabin moves to another owner", () => {
  test("the old owner loses its bookings, nights and outbox at once; the new owner gets them", async () => {
    const id = await book(ctx.guest(), A, MONDAY, MONDAY + 3);
    await assertSucceeds(setDoc(doc(ctx.ownerA(), "outbox", "m1"), { cabinId: "hytte-a", to: "kari@example.com", subject: "Hei", body: "Hei Kari", bookingId: id, lang: "nb", createdAt: serverTimestamp(), sentAt: null }));
    await assertSucceeds(setDoc(doc(ctx.admin(), "cabinOwners", "hytte-a"), { ownerEmail: OWNER_B }));
    // old owner: denied everywhere
    await assertFails(getDoc(doc(ctx.ownerA(), "bookings", id)));
    await assertFails(getDocs(query(collection(ctx.ownerA(), "bookings"), where("cabinId", "==", "hytte-a"))));
    await assertFails(getDoc(doc(ctx.ownerA(), "outbox", "m1")));
    await assertFails(getDoc(doc(ctx.ownerA(), "cabinOwners", "hytte-a")));
    let b = { id, ...(await getDoc(doc(ctx.admin(), "bookings", id))).data() };
    await assert.rejects(changeBooking(fs, ctx.ownerA(), b, "decline"));
    await assert.rejects(setBlockedNights(fs, ctx.ownerA(), "hytte-a", [MONDAY + 7], true));
    await assertFails(setDoc(doc(ctx.ownerA(), "cabins", "hytte-a"), cabinData("hytte-a", OWNER_A, { priceNight: 1 })));
    // new owner: allowed
    await assertSucceeds(getDoc(doc(ctx.ownerB(), "bookings", id)));
    await assertSucceeds(getDocs(query(collection(ctx.ownerB(), "bookings"), where("cabinId", "==", "hytte-a"))));
    await assertSucceeds(getDoc(doc(ctx.ownerB(), "outbox", "m1")));
    await changeBooking(fs, ctx.ownerB(), b, "confirm");
    b = { id, ...(await getDoc(doc(ctx.ownerB(), "bookings", id))).data() };
    assert.equal(b.status, "confirmed");
    assert.equal((await getDoc(doc(ctx.guest(), "bookingStatus", await keyOf(id)))).data().status, "confirmed");
  });
});
