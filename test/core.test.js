// Unit tests for the pure booking logic in src/lib/core.ts.  npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HOLD_MS,
  allowedActions,
  claimSlots,
  dayFromIso,
  effectiveStatus,
  guestFields,
  isoFromDay,
  nightStates,
  quote,
  setBookingSlots,
  slotKey,
  slotState,
  slugify,
  stayError,
  stayIsFree,
  todayDay,
  todayOslo,
  weekOf,
  weekStart,
  weeksForStay,
} from "../src/lib/core.ts";
import { buildIcs, fold, icsFileName } from "../src/lib/ics.ts";
import { formatAccount, iban, payInfo, payReference, validAccount } from "../src/lib/payment.ts";
import { statusKeyFromHash, statusLocation } from "../src/lib/bookings.ts";

test("day numbers round-trip and reject impossible dates", () => {
  assert.equal(dayFromIso("1970-01-01"), 0);
  assert.equal(isoFromDay(dayFromIso("2027-02-28")), "2027-02-28");
  assert.equal(dayFromIso("2027-02-30"), null);
  assert.equal(dayFromIso("27-02-01"), null);
  assert.equal(dayFromIso(""), null);
});

test("weeks start on Monday", () => {
  const monday = dayFromIso("2027-01-04");
  assert.equal(new Date(weekStart(weekOf(monday)) * 86400000).getUTCDay(), 1);
  assert.equal(weekOf(monday), weekOf(monday + 6));
  assert.equal(weekOf(monday + 7), weekOf(monday) + 1);
  assert.equal(slotKey(monday), "0");
  assert.equal(slotKey(monday + 6), "6");
  assert.deepEqual(weeksForStay(monday + 6, monday + 9), [weekOf(monday), weekOf(monday) + 1]);
  assert.equal(weeksForStay(monday + 6, monday + 34).length, 5);
});

test("pending holds expire after 72 hours", () => {
  const now = Date.now();
  assert.equal(slotState(null, now), "free");
  assert.equal(slotState({ s: "pending", t: now - 1000 }, now), "pending");
  assert.equal(slotState({ s: "pending", t: now - HOLD_MS - 1 }, now), "free");
  assert.equal(slotState({ s: "confirmed", t: 0 }, now), "confirmed");
  assert.equal(slotState({ s: "blocked", t: 0 }, now), "blocked");
});

test("claiming and releasing slots", () => {
  const monday = dayFromIso("2027-01-04");
  const w = weekOf(monday);
  const slots = claimSlots({ 6: { b: "x", s: "confirmed", t: 1 } }, w, monday + 1, monday + 3, "b1", 5);
  assert.deepEqual(Object.keys(slots).sort(), ["1", "2", "6"]);
  const docs = new Map([[w, { slots }]]);
  assert.equal(stayIsFree(docs, monday, monday + 1, 10), true);
  assert.equal(stayIsFree(docs, monday, monday + 2, 10), false);
  assert.deepEqual([...nightStates(docs, monday, monday + 3, 10).values()], ["free", "pending", "pending"]);
  assert.deepEqual(Object.keys(setBookingSlots(slots, "b1", null)), ["6"]);
  assert.equal(setBookingSlots(slots, "b1", "confirmed")["1"].s, "confirmed");
});

test("price quote", () => {
  assert.deepEqual(quote({ priceNight: 1500, cleaningFee: 500 }, 10, 13), { nights: 3, priceNight: 1500, cleaningFee: 500, total: 5000 });
  assert.equal(quote({ priceNight: 1500, cleaningFee: null }, 10, 13).total, 4500);
  assert.equal(quote({ priceNight: null }, 10, 13), null);
});

test("stay checks", () => {
  const cabin = { minNights: 2, sleeps: 4 };
  const t = todayOslo();
  assert.equal(stayError(cabin, t + 1, t + 3, 2), null);
  assert.equal(stayError(cabin, t - 1, t + 3, 2), "pastDate");
  assert.equal(stayError(cabin, t + 3, t + 3, 2), "afterCheckIn");
  assert.equal(stayError(cabin, t + 1, t + 2, 2), "minNights");
  assert.equal(stayError(cabin, t + 1, t + 30, 2), "tooManyNights");
  assert.equal(stayError(cabin, t + 1, t + 3, 5), "tooManyGuests");
  assert.equal(stayError(cabin, null, t + 3, 2), "checkInMissing");
});

test("guest contact fields", () => {
  assert.deepEqual(guestFields({ name: "  Kari  Nordmann ", email: " Kari@Example.com " }).values.email, "kari@example.com");
  assert.equal(guestFields({ name: "Kari", email: "kari@example.com" }).values.name, "Kari");
  // No URL-significant characters: they could smuggle mailto: parameters.
  for (const email of ["a@b.co?body=x", "a@b.co&cc=x", "a%40b@c.no", "a#b@c.no"]) {
    assert.equal(guestFields({ name: "Kari", email }).errors.email, "email", email);
  }
  const { errors } = guestFields({ name: "", email: "nope", phone: "abc" });
  assert.deepEqual(errors, { name: "required", email: "email", phone: "phone" });
});

test("booking status and owner actions", () => {
  const now = Date.now();
  const pending = { status: "pending", payment: "unpaid", createdAt: now - 1000 };
  assert.deepEqual(allowedActions(pending, now), ["confirm", "decline"]);
  const expired = { ...pending, createdAt: now - HOLD_MS - 1 };
  assert.equal(effectiveStatus(expired, now), "expired");
  assert.deepEqual(allowedActions(expired, now), ["decline"]);
  assert.deepEqual(allowedActions({ status: "confirmed", payment: "unpaid" }, now), ["markPaid", "cancel"]);
  assert.deepEqual(allowedActions({ status: "declined" }, now), []);
});

test("slugs", () => {
  assert.equal(slugify("Fjellbu på Høgåsen"), "fjellbu-pa-hogasen");
  assert.equal(slugify("  Ærlig hytte!! "), "aerlig-hytte");
});

test("today in Oslo follows Norwegian time, summer and winter", () => {
  const at = (iso) => todayOslo(Date.parse(iso));
  const day = (iso) => dayFromIso(iso);
  // winter (UTC+1): 23:30 UTC on 31 Dec is already 1 Jan in Oslo
  assert.equal(at("2026-12-31T22:59:00Z"), day("2026-12-31"));
  assert.equal(at("2026-12-31T23:00:00Z"), day("2027-01-01"));
  // summer (UTC+2): the new day starts at 22:00 UTC
  assert.equal(at("2027-06-30T21:59:00Z"), day("2027-06-30"));
  assert.equal(at("2027-06-30T22:00:00Z"), day("2027-07-01"));
  // the clock change itself: 28 Mar 2027 (01:00 UTC), and 31 Oct 2027
  assert.equal(at("2027-03-27T22:59:00Z"), day("2027-03-27"));
  assert.equal(at("2027-03-27T23:00:00Z"), day("2027-03-28"));
  assert.equal(at("2027-03-28T21:59:00Z"), day("2027-03-28"));
  assert.equal(at("2027-03-28T22:00:00Z"), day("2027-03-29"));
  assert.equal(at("2027-10-30T21:59:00Z"), day("2027-10-30"));
  assert.equal(at("2027-10-30T22:00:00Z"), day("2027-10-31"));
  assert.equal(at("2027-10-31T22:59:00Z"), day("2027-10-31"));
  assert.equal(at("2027-10-31T23:00:00Z"), day("2027-11-01"));
});

test("a stay can start on today's Oslo date, even when the UTC date is still yesterday", () => {
  const cabin = { minNights: 1, sleeps: 4 };
  const now = Date.parse("2027-01-01T00:30:00+01:00"); // 23:30 UTC on 31 Dec
  const oslo = todayOslo(now);
  assert.equal(oslo, dayFromIso("2027-01-01"));
  assert.equal(stayError(cabin, oslo, oslo + 1, 2, now), null);
  assert.equal(stayError(cabin, oslo - 1, oslo + 1, 2, now), "pastDate");
});

test("calendar file for a stay", () => {
  const ics = buildIcs({ uid: "abc123", summary: "Opphold: Fjellbu, Hemsedal", description: "Linje 1\nLinje 2; ok", checkIn: dayFromIso("2027-01-05"), checkOut: dayFromIso("2027-01-08"), nowMs: Date.UTC(2026, 11, 23, 10, 0, 5) });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20270105\r\n"));
  assert.ok(ics.includes("DTEND;VALUE=DATE:20270109\r\n")); // departure day included (DTEND is exclusive)
  assert.ok(ics.includes("DTSTAMP:20261223T100005Z\r\n"));
  assert.ok(ics.includes("SUMMARY:Opphold: Fjellbu\\, Hemsedal\r\n"));
  assert.ok(ics.includes("DESCRIPTION:Linje 1\\nLinje 2\\; ok\r\n"));
  assert.ok(ics.includes("UID:abc123@fjellro\r\n"));
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});

test("long calendar lines are folded without splitting characters", () => {
  const long = "SUMMARY:" + "æøå".repeat(40);
  const folded = fold(long);
  for (const line of folded.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75);
  assert.equal(folded.replace(/\r\n /g, ""), long);
  assert.equal(icsFileName("Fjellbu på Å!"), "fjellro-fjellbu-pa-a.ics");
});

test("status link: key in the fragment, only well-formed keys are read", () => {
  const key = "A".repeat(32);
  assert.deepEqual(statusLocation("nb", key), { name: "booking-nb", hash: `#${key}` });
  assert.deepEqual(statusLocation("en", key), { name: "booking-en", hash: `#${key}` });
  assert.equal(statusKeyFromHash(`#${key}`), key);
  assert.equal(statusKeyFromHash(""), "");
  assert.equal(statusKeyFromHash("#kort"), "");
  assert.equal(statusKeyFromHash(`#${key}/../x`), "");
});

test("Norwegian account numbers: check digit, format and IBAN", () => {
  assert.ok(validAccount("8601 11 17947") && validAccount("8601.11.17947"));
  for (const bad of ["86011117948", "86011171947", "8601111794", "", "00000000000", "abc"]) assert.ok(!validAccount(bad), bad);
  assert.equal(formatAccount("86011117947"), "8601 11 17947");
  assert.equal(iban("86011117947"), "NO93 8601 1117 947"); // the registry's own example
  assert.equal(payReference("aB3dE6xxxxxxxxxxxxxx"), "FJELLRO AB3DE6");
});

test("the payment deadline is never after arrival", () => {
  const owner = { account: "86011117947", holder: "Eva", days: 7 };
  assert.equal(payInfo(owner, 200, 100).dueDay, 107);
  assert.equal(payInfo(owner, 103, 100).dueDay, 103);
  assert.equal(payInfo({ ...owner, days: null }, 200, 100).dueDay, null);
});
