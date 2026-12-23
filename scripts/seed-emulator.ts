/*
 * Demo data for the local emulators, so the site and the CMS can be tried
 * without a real Firebase project. Run with the emulators going:
 *   npm run emulators      (in one terminal)
 *   npm run seed           (in another)
 *
 * Sign in to /cms with the emulator's Google popup ("Add new account"),
 * using one of the member emails below. It only ever talks to the local
 * emulator (project demo-fjellro on 127.0.0.1).
 *
 * What it seeds:
 *   - an admin, four demo owners and three hand-written cabins (fjellbu,
 *     sjohytta, vinterstua, the last one an unpublished draft)
 *   - the demo catalogue: scripts/demo-cabins/part-*.json (about 150
 *     cabins), spread over the owners
 *   - up to 5 real photos per cabin from scripts/demo-photos (manifest.json
 *     + cache/<id>.thumb.webp / <id>.full.webp), with photographer credits
 *   - bookings and owner-blocked nights on a handful of cabins
 *
 * The data is checked against the same limits as firestore.rules before
 * anything is written; a bad record stops the seed with its slug.
 */
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { Timestamp, doc, setDoc, writeBatch, type Firestore } from "firebase/firestore";
import { CATEGORY_KEYS, GEO_BOUNDS, REGION_KEYS, isCategoryKey, isRegionKey } from "../src/lib/catalog.ts";
import { SLUG, availabilityId, claimSlots, setBookingSlots, slotKey, todayOslo, weekOf, weeksForStay } from "../src/lib/core.ts";

const ADMIN = "admin@fjellro.test";
const OWNER = "eier@fjellro.test";
/** Extra demo owners for the catalogue. They can sign in to /cms like OWNER. */
const MORE_OWNERS: { email: string; name: string }[] = [
  { email: "eier2@fjellro.test", name: "Ola Fjellstad" },
  { email: "eier3@fjellro.test", name: "Ingrid Strand" },
  { email: "eier4@fjellro.test", name: "Sander Li" },
];
const CATALOG_OWNERS = [OWNER, ...MORE_OWNERS.map((o) => o.email)];

const PHOTOS_PER_CABIN = 5;
const THUMB_MAX = 150_000; // firestore.rules: photos/{id}.thumb
const FULL_MAX = 950_000; // firestore.rules: photoFull/{id}.data
const CONCURRENCY = 6;

const here = (p: string) => new URL(p, import.meta.url);
/** Where demo-cabins/ and demo-photos/ live: scripts/, or SEED_DEMO_DIR (for trying other data). */
const demoDir = process.env.SEED_DEMO_DIR ? pathToFileURL(`${process.env.SEED_DEMO_DIR.replace(/\/$/, "")}/`) : here("./");
const demo = (p: string) => new URL(p, demoDir);
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(host)) throw new Error(`Refusing to seed a non-local Firestore at ${host}.`);

// ----- helpers -----------------------------------------------------------------

type I18n = { nb: string; en: string };
type Geo = { lat: number; lng: number };

class SeedError extends Error {}
const fail = (where: string, msg: string): never => {
  throw new SeedError(`${where}: ${msg}`);
};

/** FNV-1a: a stable 32-bit hash of a string. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
/** Small deterministic PRNG (mulberry32), seeded per cabin. */
function rng(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A deterministic alphanumeric id of the given length (booking ids, status keys). */
function stableId(seed: string, length: number): string {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const r = rng(seed);
  return Array.from({ length }, () => abc[Math.floor(r() * abc.length)]).join("");
}

async function pool<T>(items: T[], limit: number, fn: (item: T, i: number) => Promise<void>) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i], i);
    }
  });
  await Promise.all(workers);
}

// ----- demo cabin records --------------------------------------------------------

interface DemoRecord {
  slug: string;
  name: I18n;
  location: I18n;
  summary: I18n;
  description: I18n;
  amenities: I18n;
  category: (typeof CATEGORY_KEYS)[number];
  region: (typeof REGION_KEYS)[number];
  geo: Geo;
  sleeps: number;
  bedrooms: number;
  bathrooms: number;
  areaM2: number;
  priceNight: number;
  cleaningFee: number | null;
  minNights: number;
  payment: I18n;
}

const RECORD_KEYS = [
  "slug", "name", "location", "summary", "description", "amenities", "category", "region", "geo",
  "sleeps", "bedrooms", "bathrooms", "areaM2", "priceNight", "cleaningFee", "minNights", "payment",
];

function checkI18n(where: string, v: unknown, max: number, required: boolean): I18n {
  if (!v || typeof v !== "object" || Array.isArray(v)) return fail(where, "must be an object {nb, en}");
  const keys = Object.keys(v).sort().join(",");
  if (keys !== "en,nb") return fail(where, `must have exactly the keys nb and en (has ${keys || "none"})`);
  const o = v as Record<string, unknown>;
  for (const lang of ["nb", "en"]) {
    const s = o[lang];
    if (typeof s !== "string") fail(`${where}.${lang}`, "must be a string");
    else if (s.length > max) fail(`${where}.${lang}`, `is ${s.length} characters, max ${max}`);
    else if (required && !s.trim()) fail(`${where}.${lang}`, "must not be empty");
  }
  return { nb: o.nb as string, en: o.en as string };
}
function checkInt(where: string, v: unknown, lo: number, hi: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > hi) fail(where, `must be a whole number from ${lo} to ${hi} (got ${JSON.stringify(v)})`);
  return v as number;
}

/** Checks one record against the rules' limits; throws with the slug on bad data. */
function checkRecord(raw: unknown, file: string, index: number): DemoRecord {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail(`${file}[${index}]`, "is not an object");
  const r = raw as Record<string, unknown>;
  const slug = typeof r.slug === "string" ? r.slug : "";
  const at = `${file} "${slug || `#${index}`}"`;
  if (!SLUG.test(slug)) fail(at, "slug must be a–z, 0–9 and hyphens, 1–60 characters, no hyphen at either end");
  const extra = Object.keys(r).filter((k) => !RECORD_KEYS.includes(k));
  const missing = RECORD_KEYS.filter((k) => !(k in r));
  if (extra.length) fail(at, `unknown keys: ${extra.join(", ")}`);
  if (missing.length) fail(at, `missing keys: ${missing.join(", ")}`);

  if (!isCategoryKey(r.category)) fail(`${at}.category`, `must be one of ${CATEGORY_KEYS.join(", ")} (got ${JSON.stringify(r.category)})`);
  if (!isRegionKey(r.region)) fail(`${at}.region`, `must be one of ${REGION_KEYS.join(", ")} (got ${JSON.stringify(r.region)})`);
  const g = r.geo as Record<string, unknown> | null;
  if (!g || typeof g !== "object" || Object.keys(g).sort().join(",") !== "lat,lng") fail(`${at}.geo`, "must be {lat, lng}");
  const { minLat, maxLat, minLng, maxLng } = GEO_BOUNDS;
  if (typeof g!.lat !== "number" || !Number.isFinite(g!.lat) || g!.lat < minLat || g!.lat > maxLat) fail(`${at}.geo.lat`, `must be a number from ${minLat} to ${maxLat}`);
  if (typeof g!.lng !== "number" || !Number.isFinite(g!.lng) || g!.lng < minLng || g!.lng > maxLng) fail(`${at}.geo.lng`, `must be a number from ${minLng} to ${maxLng}`);

  const rec: DemoRecord = {
    slug,
    name: checkI18n(`${at}.name`, r.name, 120, true),
    location: checkI18n(`${at}.location`, r.location, 120, false),
    summary: checkI18n(`${at}.summary`, r.summary, 300, false),
    description: checkI18n(`${at}.description`, r.description, 8000, false),
    amenities: checkI18n(`${at}.amenities`, r.amenities, 4000, false),
    category: r.category as DemoRecord["category"],
    region: r.region as DemoRecord["region"],
    geo: { lat: g!.lat as number, lng: g!.lng as number },
    sleeps: checkInt(`${at}.sleeps`, r.sleeps, 1, 30),
    bedrooms: checkInt(`${at}.bedrooms`, r.bedrooms, 0, 50),
    bathrooms: checkInt(`${at}.bathrooms`, r.bathrooms, 0, 50),
    areaM2: checkInt(`${at}.areaM2`, r.areaM2, 1, 5000),
    // A demo cabin must be bookable, so it needs a price.
    priceNight: checkInt(`${at}.priceNight`, r.priceNight, 1, 1_000_000),
    cleaningFee: r.cleaningFee === null ? null : checkInt(`${at}.cleaningFee`, r.cleaningFee, 0, 1_000_000),
    minNights: checkInt(`${at}.minNights`, r.minNights, 1, 28),
    payment: checkI18n(`${at}.payment`, r.payment, 3000, true),
  };
  return rec;
}

function loadRecords(reserved: string[]): DemoRecord[] {
  const out: DemoRecord[] = [];
  const seen = new Set(reserved);
  for (const part of ["part-1.json", "part-2.json", "part-3.json"]) {
    const url = demo(`demo-cabins/${part}`);
    if (!existsSync(url)) {
      console.warn(`  ! scripts/demo-cabins/${part} not found: skipped.`);
      continue;
    }
    let list: unknown;
    try {
      list = JSON.parse(readFileSync(url, "utf8"));
    } catch (e) {
      throw new SeedError(`scripts/demo-cabins/${part} is not valid JSON: ${(e as Error).message}`);
    }
    if (!Array.isArray(list)) throw new SeedError(`scripts/demo-cabins/${part} must be a JSON array.`);
    list.forEach((raw, i) => {
      const rec = checkRecord(raw, part, i);
      if (seen.has(rec.slug)) {
        console.warn(`  ! ${part}: duplicate slug "${rec.slug}" skipped.`);
        return;
      }
      seen.add(rec.slug);
      out.push(rec);
    });
  }
  return out;
}

// ----- photos --------------------------------------------------------------------

interface PoolPhoto {
  id: string;
  interior: boolean;
  /** A landscape "view" shot: fine in a gallery, never as the cover. */
  view: boolean;
  /** Photos sharing a place key show the same building or spot. */
  place: string;
  categories: string[];
  alt: I18n;
  credit: string;
  thumb: string; // base64
  full: string; // base64
  width: number; // thumb dimensions
  height: number;
  uses: number;
  coverUses: number;
}

/** Width and height of a WebP file, from its header (VP8, VP8L or VP8X). */
function webpSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X") return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  if (chunk === "VP8L") {
    const b = buf.readUInt32LE(21);
    return { width: 1 + (b & 0x3fff), height: 1 + ((b >>> 14) & 0x3fff) };
  }
  if (chunk === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  return null;
}

const firstString = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (typeof o[k] === "string" && (o[k] as string).trim()) return (o[k] as string).trim();
  return "";
};
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** The photo pool, or [] (with a warning) when the photo files aren't there yet. */
function loadPhotoPool(): PoolPhoto[] {
  const manifestUrl = demo("demo-photos/manifest.json");
  if (!existsSync(manifestUrl)) {
    console.warn("  ! scripts/demo-photos/manifest.json not found: seeding without photos.");
    return [];
  }
  const manifest = JSON.parse(readFileSync(manifestUrl, "utf8"));
  const entries: Record<string, unknown>[] = Array.isArray(manifest) ? manifest : manifest.photos || manifest.items || [];
  // index.json (from fetch.mjs) lists the cached photos with their sizes.
  // The files themselves are the truth: without an index, sizes come from the WebP header.
  const indexUrl = demo("demo-photos/cache/index.json");
  const thumbDims = new Map<string, { width: number; height: number }>();
  if (existsSync(indexUrl)) {
    for (const r of JSON.parse(readFileSync(indexUrl, "utf8")) as { id?: string; thumb?: { width?: number; height?: number } }[]) {
      if (r.id && Number.isInteger(r.thumb?.width) && Number.isInteger(r.thumb?.height)) thumbDims.set(r.id, { width: r.thumb!.width!, height: r.thumb!.height! });
    }
  } else console.warn("  ! scripts/demo-photos/cache/index.json not found: using whatever files are in cache/.");

  const out: PoolPhoto[] = [];
  const skipped: string[] = [];
  for (const e of entries) {
    const id = firstString(e, ["id"]);
    if (!id || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) {
      skipped.push(`${id || "(no id)"}: bad id`);
      continue;
    }
    const thumbUrl = demo(`demo-photos/cache/${id}.thumb.webp`);
    const fullUrl = demo(`demo-photos/cache/${id}.full.webp`);
    if (!existsSync(thumbUrl) || !existsSync(fullUrl)) {
      skipped.push(`${id}: not cached`);
      continue;
    }
    const thumbBuf = readFileSync(thumbUrl);
    const size = thumbDims.get(id) ?? webpSize(thumbBuf);
    const thumb = thumbBuf.toString("base64");
    const full = readFileSync(fullUrl).toString("base64");
    if (!size || size.width < 1 || size.height < 1 || size.width > 12000 || size.height > 12000) {
      skipped.push(`${id}: thumb is not a readable WebP`);
      continue;
    }
    if (thumb.length > THUMB_MAX || full.length > FULL_MAX) {
      skipped.push(`${id}: too large (thumb ${thumb.length}, full ${full.length} base64 chars; limits ${THUMB_MAX} / ${FULL_MAX})`);
      continue;
    }
    const kind = firstString(e, ["kind", "type", "role", "shot"]).toLowerCase();
    const cats = Array.isArray(e.categories) ? (e.categories as unknown[]).filter((c): c is string => typeof c === "string") : [];
    const rawAlt = e.alt as unknown;
    const alt: I18n =
      typeof rawAlt === "string"
        ? { nb: rawAlt, en: rawAlt }
        : rawAlt && typeof rawAlt === "object"
          ? { nb: String((rawAlt as I18n).nb || ""), en: String((rawAlt as I18n).en || "") }
          : { nb: "", en: "" };
    const author = firstString(e, ["author", "photographer", "artist", "creator"]);
    const license = firstString(e, ["license", "licence", "licenseShort", "licenseName"]);
    const credit = author ? clip(`Foto: ${author}${license ? `, ${license}` : ""}`, 300) : "";
    out.push({
      id,
      interior: kind.includes("interior") || e.interior === true,
      view: kind === "view",
      place: typeof e.place === "string" ? e.place : "",
      categories: cats,
      alt: { nb: clip(alt.nb.trim(), 200), en: clip(alt.en.trim(), 200) },
      credit,
      thumb,
      full,
      width: size.width,
      height: size.height,
      uses: 0,
      coverUses: 0,
    });
  }
  if (skipped.length) console.warn(`  ! ${skipped.length} photo(s) skipped:\n    ${skipped.slice(0, 15).join("\n    ")}${skipped.length > 15 ? "\n    …" : ""}`);
  return out;
}

/**
 * Up to 5 photos for one cabin: 3–4 exteriors/views of its category first
 * (the first is the cover), then 1–2 interiors. Deterministic per slug, and
 * least-used photos first, so covers repeat as rarely as the pool allows.
 */
function pickPhotos(photos: PoolPhoto[], slug: string, category: string): PoolPhoto[] {
  if (!photos.length) return [];
  const r = rng(`photos:${slug}`);
  // A random tie-break order per cabin, fixed by the slug.
  const order = new Map(photos.map((p) => [p.id, r()]));
  const by = (key: (p: PoolPhoto) => number) => (a: PoolPhoto, b: PoolPhoto) => key(a) - key(b) || a.uses - b.uses || order.get(a.id)! - order.get(b.id)!;
  const exteriors = photos.filter((p) => !p.interior);
  const interiors = photos.filter((p) => p.interior);
  const matching = exteriors.filter((p) => p.categories.includes(category));
  const chosen: PoolPhoto[] = [];
  const take = (list: PoolPhoto[], n: number, cmp: (a: PoolPhoto, b: PoolPhoto) => number) => {
    for (const p of list.filter((x) => !chosen.includes(x)).sort(cmp).slice(0, n)) chosen.push(p);
  };

  const nExt = r() < 0.5 ? 3 : 4;
  // Cover: an exterior (not a landscape view) of the cabin's category, least used as a cover.
  const coverPool = matching.filter((p) => !p.view);
  take(coverPool.length ? coverPool : matching.length ? matching : exteriors, 1, by((p) => p.coverUses));
  // Then more of the same place, so the gallery shows the same cabin from other angles.
  const place = chosen[0]?.place;
  if (place) take(exteriors.filter((p) => p.place === place), nExt - chosen.length, by((p) => p.uses));
  take(matching, nExt - chosen.length, by((p) => p.uses));
  take(exteriors, nExt - chosen.length, by((p) => p.uses)); // other categories if the category is thin
  take(interiors, PHOTOS_PER_CABIN - chosen.length, by((p) => p.uses));
  take(exteriors, PHOTOS_PER_CABIN - chosen.length, by((p) => p.uses)); // no interiors left

  chosen.forEach((p, i) => {
    p.uses++;
    if (i === 0) p.coverUses++;
  });
  // An exterior-only pick still opens on its cover; interiors were added last.
  return chosen;
}

// ----- the seed ------------------------------------------------------------------

const terms = (payment: I18n) => ({
  version: 1,
  nb: {
    cancellation: "Gratis avbestilling inntil 30 dager før ankomst. Deretter refunderes 50 % fram til 14 dager før.",
    deposit: "Ingen depositum.",
    payment: payment.nb,
    houseRules: "Ankomst etter kl. 15, avreise innen kl. 12. Ingen røyking innendørs.",
  },
  en: {
    cancellation: "Free cancellation up to 30 days before arrival. After that, 50% is refunded until 14 days before.",
    deposit: "No deposit.",
    payment: payment.en,
    houseRules: "Check-in from 3 pm, check-out by 12 noon. No smoking indoors.",
  },
});
const blankTerms = { cancellation: "", deposit: "", payment: "", houseRules: "" };
const EN_PAYMENT = "Bank transfer or Vipps, details in the confirmation.";

type CabinDoc = ReturnType<typeof handWritten>[number];
function handWritten(now: Timestamp) {
  return [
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
      sleeps: 6 as number | null, bedrooms: 3 as number | null, bathrooms: 0 as number | null, areaM2: 64 as number | null,
      priceNight: 1450 as number | null, cleaningFee: 600 as number | null, minNights: 2,
      terms: terms({ nb: "Betal til kontonummer 1234.56.78903 eller Vipps 900 00 000, merk med navn og datoer.", en: EN_PAYMENT }),
      category: "mountain" as string, region: "jotunheimen" as string, geo: { lat: 61.5212, lng: 8.4205 } as Geo | null,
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
      terms: terms({ nb: "Betal med Vipps til 900 00 001 innen 7 dager etter bekreftelse.", en: EN_PAYMENT }),
      category: "lake", region: "valdres", geo: { lat: 61.1489, lng: 8.5603 },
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
      category: "mountain", region: "rondane", geo: null,
      updatedAt: now,
    },
  ];
}

function cabinFromRecord(r: DemoRecord, now: Timestamp): CabinDoc {
  return {
    slug: r.slug,
    published: true,
    name: r.name, location: r.location, summary: r.summary, description: r.description, amenities: r.amenities,
    sleeps: r.sleeps, bedrooms: r.bedrooms, bathrooms: r.bathrooms, areaM2: r.areaM2,
    priceNight: r.priceNight, cleaningFee: r.cleaningFee, minNights: r.minNights,
    terms: terms(r.payment),
    category: r.category, region: r.region, geo: { lat: r.geo.lat, lng: r.geo.lng },
    updatedAt: now,
  };
}

// Read and check everything before touching the emulator.
const now = Timestamp.now();
const started = Date.now();
console.log("Reading demo data …");
let records: DemoRecord[];
let photoPool: PoolPhoto[];
try {
  const base = handWritten(now);
  records = loadRecords(base.map((c) => c.slug));
  photoPool = loadPhotoPool();
} catch (e) {
  if (e instanceof SeedError) {
    console.error(`\nBad demo data, nothing was written.\n  ${e.message}`);
    process.exit(1);
  }
  throw e;
}

const cabins: CabinDoc[] = [...handWritten(now), ...records.map((r) => cabinFromRecord(r, now))];
const ownerOf = new Map<string, string>([["fjellbu", OWNER], ["sjohytta", OWNER], ["vinterstua", ADMIN]]);
records.forEach((r, i) => ownerOf.set(r.slug, CATALOG_OWNERS[i % CATALOG_OWNERS.length]));

// Photos are chosen up front, in a fixed order, so the choice is the same on every run.
const photosOf = new Map<string, PoolPhoto[]>();
for (const c of cabins) if (c.published) photosOf.set(c.slug, pickPhotos(photoPool, c.slug, c.category));

const env = await initializeTestEnvironment({
  projectId: "demo-fjellro",
  firestore: { host, port: Number(port), rules: readFileSync(here("../firestore.rules"), "utf8") },
});
await env.clearFirestore();

let photosWritten = 0;
let bookingsWritten = 0;
let blockedNights = 0;
const bookedCabins = new Set<string>();

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore() as unknown as Firestore;
  await setDoc(doc(db, "members", ADMIN), { role: "admin", name: "Admin Testesen", invitedBy: "seed", createdAt: now });
  await setDoc(doc(db, "members", OWNER), { role: "owner", name: "Eva Eier", invitedBy: ADMIN, createdAt: now });
  for (const o of MORE_OWNERS) await setDoc(doc(db, "members", o.email), { role: "owner", name: o.name, invitedBy: ADMIN, createdAt: now });

  // Each cabin with its owner doc and photo thumbnails in one batch, then
  // its full-size photos one by one (each up to ~1 MB).
  let done = 0;
  await pool(cabins, CONCURRENCY, async (c) => {
    const picked = photosOf.get(c.slug) || [];
    const batch = writeBatch(db);
    batch.set(doc(db, "cabins", c.slug), c);
    batch.set(doc(db, "cabinOwners", c.slug), { ownerEmail: ownerOf.get(c.slug)! });
    const ids = picked.map((p, sort) => `${String(sort).padStart(2, "0")}-${p.id}`.slice(0, 120));
    picked.forEach((p, sort) => {
      const photo: Record<string, unknown> = { mime: "image/webp", thumb: p.thumb, width: p.width, height: p.height, alt: p.alt, sort };
      if (p.credit) photo.credit = p.credit;
      batch.set(doc(db, "cabins", c.slug, "photos", ids[sort]), photo);
    });
    await batch.commit();
    for (const [sort, p] of picked.entries()) {
      await setDoc(doc(db, "cabins", c.slug, "photoFull", ids[sort]), { mime: "image/webp", data: p.full });
      photosWritten++;
    }
    done++;
    if (done % 25 === 0 || done === cabins.length) console.log(`  ${done}/${cabins.length} cabins written`);
  });

  // ----- bookings and blocked nights -----
  const today = todayOslo();
  type Guest = { name: string; email: string; lang: "nb" | "en"; message?: string };
  const GUESTS: Guest[] = [
    { name: "Kari Nordmann", email: "kari@example.com", lang: "nb", message: "Vi gleder oss! Er det greit å ta med hund?" },
    { name: "Alex Smith", email: "alex@example.com", lang: "en" },
    { name: "Jonas Berg", email: "jonas.berg@example.com", lang: "nb", message: "Kommer sent fredag kveld, rundt kl. 22." },
    { name: "Sofie Hansen", email: "sofie.h@example.com", lang: "nb" },
    { name: "Lena Müller", email: "lena.mueller@example.com", lang: "en", message: "Is there a shop nearby?" },
    { name: "Magnus Olsen", email: "magnus@example.com", lang: "nb" },
    { name: "Emma Johansson", email: "emma.j@example.com", lang: "en", message: "We are two adults and a small child." },
    { name: "Thomas Dahl", email: "thomas.dahl@example.com", lang: "nb" },
  ];
  const book = async (cabin: CabinDoc, seed: string, checkIn: number, checkOut: number, status: "pending" | "confirmed", payment: "unpaid" | "paid", guest: Guest, ids?: { id: string; statusKey: string }) => {
    const id = ids?.id ?? stableId(`booking:${seed}`, 20);
    const statusKey = ids?.statusKey ?? stableId(`status:${seed}`, 32);
    const nights = checkOut - checkIn;
    const cleaningFee = cabin.cleaningFee ?? 0;
    const total = nights * (cabin.priceNight as number) + cleaningFee;
    const guests = Math.min(2, cabin.sleeps ?? 2);
    await setDoc(doc(db, "bookings", id), {
      cabinId: cabin.slug, checkIn, checkOut, nights, guests,
      name: guest.name, email: guest.email, phone: "",
      message: status === "pending" ? guest.message || "" : "",
      lang: guest.lang, status, payment, priceNight: cabin.priceNight, cleaningFee, total,
      terms: cabin.terms, termsAccepted: true, ownerNote: "", statusKey, createdAt: now, updatedAt: now,
    });
    await setDoc(doc(db, "bookingStatus", statusKey), {
      bookingId: id, createdAt: now, cabinId: cabin.slug, checkIn, checkOut, guests, status, payment, total, lang: guest.lang, updatedAt: now,
    });
    for (const w of weeksForStay(checkIn, checkOut)) {
      let slots = claimSlots({}, w, checkIn, checkOut, id, now);
      if (status === "confirmed") slots = setBookingSlots(slots, id, "confirmed");
      await setDoc(
        doc(db, "availability", availabilityId(cabin.slug, w)),
        { cabinId: cabin.slug, week: w, slots, lastBooking: id, lastConfirm: status === "confirmed" ? id : "" },
        { merge: true },
      );
    }
    bookingsWritten++;
    bookedCabins.add(cabin.slug);
  };
  /** Owner-blocked nights [from, to), like setBlockedNights in the CMS. */
  const block = async (cabin: CabinDoc, from: number, to: number) => {
    const byWeek = new Map<number, Record<string, unknown>>();
    for (let d = from; d < to; d++) {
      const w = weekOf(d);
      if (!byWeek.has(w)) byWeek.set(w, {});
      byWeek.get(w)![slotKey(d)] = { b: "owner", s: "blocked", t: now };
      blockedNights++;
    }
    for (const [w, slots] of byWeek) {
      await setDoc(doc(db, "availability", availabilityId(cabin.slug, w)), { cabinId: cabin.slug, week: w, slots }, { merge: true });
    }
    bookedCabins.add(cabin.slug);
  };

  // The original demo: one pending request and one confirmed, paid stay at Fjellbu.
  const fjellbu = cabins[0];
  await book(fjellbu, "fjellbu-1", today + 10, today + 13, "pending", "unpaid", GUESTS[0], { id: "demoPendingRequest01", statusKey: "demoPendingStatusKey000001" });
  await book(fjellbu, "fjellbu-2", today + 24, today + 28, "confirmed", "paid", GUESTS[1], { id: "demoConfirmedStay001", statusKey: "demoConfirmedStatusKey0001" });

  // About 15 catalogue cabins get a few stays each, without overlaps.
  const catalogue = cabins.filter((c) => c.published && c.slug !== "fjellbu" && c.slug !== "sjohytta");
  const step = Math.max(1, Math.floor(catalogue.length / 15));
  const chosen = [cabins[1], ...catalogue.filter((_, i) => i % step === 0).slice(0, 15)];
  for (const c of chosen) {
    const r = rng(`bookings:${c.slug}`);
    const min = Math.max(1, c.minNights);
    let day = today + 3 + Math.floor(r() * 10);
    const plans = 2 + Math.floor(r() * 3); // 2–4 entries per cabin
    for (let k = 0; k < plans; k++) {
      const nights = Math.min(28, min + Math.floor(r() * 5));
      const kind = r();
      const guest = GUESTS[Math.floor(r() * GUESTS.length)];
      if (kind < 0.45) await book(c, `${c.slug}-${k}`, day, day + nights, "confirmed", r() < 0.6 ? "paid" : "unpaid", guest);
      else if (kind < 0.7) await book(c, `${c.slug}-${k}`, day, day + nights, "pending", "unpaid", guest);
      else await block(c, day, day + Math.min(nights, 7));
      day += nights + 2 + Math.floor(r() * 12);
    }
  }
});

await env.cleanup();

// ----- summary -------------------------------------------------------------------

const count = (key: "category" | "region") => {
  const m = new Map<string, number>();
  for (const c of cabins) m.set(c[key] || "(none)", (m.get(c[key] || "(none)") || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ");
};
const usedPhotos = photoPool.filter((p) => p.uses > 0);
const maxCover = Math.max(0, ...photoPool.map((p) => p.coverUses));
const perOwner = [ADMIN, ...CATALOG_OWNERS].map((e) => `${e} ${[...ownerOf.values()].filter((o) => o === e).length}`).join(", ");
console.log(`
Seeded the emulator in ${((Date.now() - started) / 1000).toFixed(1)} s.
  Cabins:    ${cabins.length} (${cabins.filter((c) => c.published).length} published; ${records.length} from scripts/demo-cabins)
  Category:  ${count("category")}
  Region:    ${count("region")}
  Owners:    ${perOwner}
  Photos:    ${photosWritten} written from a pool of ${photoPool.length} (${usedPhotos.length} used; most covers from one photo: ${maxCover})
  Bookings:  ${bookingsWritten} on ${bookedCabins.size} cabins, plus ${blockedNights} owner-blocked nights

  Admin:  ${ADMIN}
  Owners: ${CATALOG_OWNERS.join(", ")}
  Guest status page: /bestilling/demoPendingStatusKey000001`);
