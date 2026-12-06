/*
 * Demo data for the local emulators, so the site and the CMS can be tried
 * without a real Firebase project. Run with the emulators going:
 *   npm run emulators      (in one terminal)
 *   npm run seed           (in another)
 *
 * Sign in to /cms with the emulator's Google popup ("Add new account"),
 * using one of the member emails below. It only ever talks to the local
 * emulator (project demo-fjellro on 127.0.0.1).
 */
import { readFileSync } from "node:fs";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { Timestamp, doc, setDoc } from "firebase/firestore";
import { availabilityId, claimSlots, setBookingSlots, todayDay, weeksForStay } from "../src/lib/core.ts";

const ADMIN = "admin@fjellro.test";
const OWNER = "eier@fjellro.test";
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");

const env = await initializeTestEnvironment({
  projectId: "demo-fjellro",
  firestore: { host, port: Number(port), rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
});
await env.clearFirestore();

const terms = (payment: string) => ({
  version: 1,
  nb: {
    cancellation: "Gratis avbestilling inntil 30 dager før ankomst. Deretter refunderes 50 % fram til 14 dager før.",
    deposit: "Ingen depositum.",
    payment,
    houseRules: "Ankomst etter kl. 15, avreise innen kl. 12. Ingen røyking innendørs.",
  },
  en: {
    cancellation: "Free cancellation up to 30 days before arrival. After that, 50% is refunded until 14 days before.",
    deposit: "No deposit.",
    payment: "Bank transfer or Vipps, details in the confirmation.",
    houseRules: "Check-in from 3 pm, check-out by 12 noon. No smoking indoors.",
  },
});

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const now = Timestamp.now();
  await setDoc(doc(db, "members", ADMIN), { role: "admin", name: "Admin Testesen", invitedBy: "seed", createdAt: now });
  await setDoc(doc(db, "members", OWNER), { role: "owner", name: "Eva Eier", invitedBy: ADMIN, createdAt: now });

  const blankTerms = { cancellation: "", deposit: "", payment: "", houseRules: "" };
  const cabins = [
    {
      slug: "fjellbu",
      published: true,
      name: { nb: "Fjellbu", en: "Fjellbu" },
      location: { nb: "Jotunheimen, 1 100 moh.", en: "Jotunheimen, 1,100 m above sea level" },
      summary: { nb: "Tømmerhytte med utsikt mot breen, ved og stillhet.", en: "Log cabin facing the glacier: firewood and silence." },
      description: {
        nb: "Fjellbu ligger alene på en kolle over tregrensen. Om morgenen ligger tåka i dalen under deg.\n\nHytta har vedovn, solcellestrøm og vann fra bekken om sommeren.",
        en: "Fjellbu sits alone on a knoll above the tree line. In the morning, mist fills the valley below.\n\nThe cabin has a wood stove, solar power and stream water in summer.",
      },
      amenities: { nb: "Vedovn\nSolcellestrøm\nUtedo\nBadstue", en: "Wood stove\nSolar power\nOuthouse\nSauna" },
      sleeps: 6, bedrooms: 3, bathrooms: 0, areaM2: 64,
      priceNight: 1450, cleaningFee: 600, minNights: 2,
      terms: terms("Betal til kontonummer 1234.56.78903 eller Vipps 900 00 000, merk med navn og datoer."),
      updatedAt: now,
    },
    {
      slug: "sjohytta",
      published: true,
      name: { nb: "Sjøhytta", en: "The Lake Cabin" },
      location: { nb: "Valdres, ved Vangsmjøse", en: "Valdres, by Lake Vangsmjøse" },
      summary: { nb: "Liten hytte ved vannet, med robåt og brygge.", en: "A small cabin by the water, with a rowing boat and a jetty." },
      description: { nb: "Fra brygga ser du rett over til Grindaheim.", en: "From the jetty you look straight across to Grindaheim." },
      amenities: { nb: "Robåt\nBrygge\nStrøm", en: "Rowing boat\nJetty\nElectricity" },
      sleeps: 4, bedrooms: 2, bathrooms: 1, areaM2: 45,
      priceNight: 1100, cleaningFee: null, minNights: 1,
      terms: terms("Betal med Vipps til 900 00 001 innen 7 dager etter bekreftelse."),
      updatedAt: now,
    },
    {
      slug: "vinterstua",
      published: false,
      name: { nb: "Vinterstua", en: "" },
      location: { nb: "", en: "" }, summary: { nb: "", en: "" }, description: { nb: "", en: "" }, amenities: { nb: "", en: "" },
      sleeps: null, bedrooms: null, bathrooms: null, areaM2: null,
      priceNight: null, cleaningFee: null, minNights: 1,
      terms: { version: 1, nb: { ...blankTerms }, en: { ...blankTerms } },
      updatedAt: now,
    },
  ];
  for (const c of cabins) await setDoc(doc(db, "cabins", c.slug), c);
  // Owners live in a private doc, not on the public cabin.
  const owners: Record<string, string> = { fjellbu: OWNER, sjohytta: OWNER, vinterstua: ADMIN };
  for (const [slug, ownerEmail] of Object.entries(owners)) await setDoc(doc(db, "cabinOwners", slug), { ownerEmail });

  // One pending request and one confirmed, paid stay at Fjellbu.
  const today = todayDay();
  const fjellbu = cabins[0];
  type Guest = { name: string; email: string; lang: "nb" | "en" };
  const book = async (id: string, statusKey: string, checkIn: number, checkOut: number, status: "pending" | "confirmed", payment: "unpaid" | "paid", guest: Guest) => {
    const nights = checkOut - checkIn;
    const total = nights * (fjellbu.priceNight as number) + (fjellbu.cleaningFee as number);
    await setDoc(doc(db, "bookings", id), {
      cabinId: fjellbu.slug, checkIn, checkOut, nights, guests: 2,
      name: guest.name, email: guest.email, phone: "",
      message: status === "pending" ? "Vi gleder oss! Er det greit å ta med hund?" : "",
      lang: guest.lang, status, payment, priceNight: fjellbu.priceNight, cleaningFee: fjellbu.cleaningFee, total,
      terms: fjellbu.terms, termsAccepted: true, ownerNote: "", statusKey, createdAt: now, updatedAt: now,
    });
    await setDoc(doc(db, "bookingStatus", statusKey), {
      bookingId: id, createdAt: now, cabinId: fjellbu.slug, checkIn, checkOut, guests: 2, status, payment, total, lang: guest.lang, updatedAt: now,
    });
    for (const w of weeksForStay(checkIn, checkOut)) {
      let slots = claimSlots({}, w, checkIn, checkOut, id, now);
      if (status === "confirmed") slots = setBookingSlots(slots, id, "confirmed");
      await setDoc(
        doc(db, "availability", availabilityId(fjellbu.slug, w)),
        { cabinId: fjellbu.slug, week: w, slots, lastBooking: id, lastConfirm: status === "confirmed" ? id : "" },
        { merge: true },
      );
    }
  };
  await book("demoPendingRequest01", "demoPendingStatusKey000001", today + 10, today + 13, "pending", "unpaid", { name: "Kari Nordmann", email: "kari@example.com", lang: "nb" });
  await book("demoConfirmedStay001", "demoConfirmedStatusKey0001", today + 24, today + 28, "confirmed", "paid", { name: "Alex Smith", email: "alex@example.com", lang: "en" });
});

await env.cleanup();
console.log(`Seeded the emulator.
  Admin:  ${ADMIN}
  Owner:  ${OWNER}
  Guest status page: /bestilling/demoPendingStatusKey000001`);
