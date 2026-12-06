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
  weekOf,
  weekStart,
  weeksForStay,
} from "../src/lib/core.ts";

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
  const t = todayDay();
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
