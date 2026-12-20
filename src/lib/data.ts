/*
 * Public reads, plus useAsyncData(): data a page needs is fetched during
 * the build's prerender (so the HTML has real content for search engines
 * and first paint), handed to the browser in vite-ssg's initial state, and
 * refreshed in the browser so prices and availability are current.
 */
import { inject, onMounted, onServerPrefetch, ref, shallowRef, type InjectionKey, type Ref } from "vue";
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from "firebase/firestore/lite";
import { canRead, db } from "./firebase.ts";
import type { BookingStatusDoc, Cabin, PageKey, Photo, SitePage } from "./types.ts";
import { isCategoryKey, isRegionKey } from "./catalog.ts";

export const STATE: InjectionKey<Record<string, unknown>> = Symbol("ssg-state");

export interface AsyncData<T> {
  data: Ref<T | null>;
  pending: Ref<boolean>;
  /** "load" (network/other) or "config" (deployed without Firebase config). */
  error: Ref<"" | "load" | "config">;
  reload: () => Promise<void>;
}

/** Firestore Timestamps can't go into the serialized state: drop them. */
function plain<T extends object>(data: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") continue;
    out[k] = v;
  }
  return out as T;
}

export function useAsyncData<T>(key: string, fetcher: () => Promise<T>): AsyncData<T> {
  const state = inject(STATE, {});
  const data = shallowRef<T | null>((state[key] as T | undefined) ?? null) as Ref<T | null>;
  const pending = ref(data.value === null);
  const error = ref<"" | "load" | "config">("");

  async function reload() {
    if (!canRead) {
      // Prerender without a project (test mode): keep "loading" so the
      // browser's first render matches; the browser then reports it.
      if (!import.meta.env.SSR) {
        pending.value = false;
        error.value = "config";
      }
      return;
    }
    error.value = "";
    pending.value = data.value === null;
    try {
      data.value = await fetcher();
      if (import.meta.env.SSR) state[key] = data.value;
    } catch (err) {
      if (import.meta.env.SSR) console.warn(`[prerender] ${key}:`, err);
      else console.error(err);
      if (data.value === null) error.value = "load";
    } finally {
      pending.value = false;
    }
  }

  if (import.meta.env.SSR) onServerPrefetch(reload);
  else onMounted(reload);
  return { data, pending, error, reload };
}

// ----- site pages ------------------------------------------------------------

/** Default site text, used until the admin writes their own in the CMS. */
export const DEFAULT_PAGES: Record<PageKey, SitePage> = {
  home: {
    title: { nb: "Der fjellet blir stille", en: "Where the mountains go quiet" },
    lead: { nb: "Langt fra alt annet. Finn hytta som passer deg, og book direkte hos oss.", en: "Far from everything else. Find the cabin that suits you and book directly with us." },
    body: { nb: "", en: "" },
  },
  about: {
    title: { nb: "Om oss", en: "About us" },
    lead: { nb: "", en: "" },
    body: { nb: "Her kommer en kort tekst om Fjellro og hyttene.", en: "A short text about Fjellro and the cabins will go here." },
  },
  contact: {
    title: { nb: "Kontakt", en: "Contact" },
    lead: { nb: "", en: "" },
    body: { nb: "Her kommer kontaktinformasjon.", en: "Contact details will go here." },
  },
  privacy: {
    title: { nb: "Personvern", en: "Privacy" },
    lead: { nb: "", en: "" },
    body: {
      nb: "PLASSHOLDER: Personvernerklæringen er ikke skrevet ennå. Den må beskrive hvilke opplysninger vi samler inn når du sender en bookingforespørsel (navn, e-post, telefon, melding og datoer), at de lagres hos Google Firebase (Cloud Firestore) og deles med eieren av hytta, hvor lenge de lagres, og hvordan du får innsyn eller sletting.",
      en: "PLACEHOLDER: The privacy notice hasn't been written yet. It must describe what we collect when you send a booking request (name, email, phone, message and dates), that it's stored with Google Firebase (Cloud Firestore) and shared with the cabin's owner, how long it's kept, and how to see or delete it.",
    },
  },
};

export async function loadPage(key: PageKey): Promise<SitePage> {
  const snap = await getDoc(doc(db, "pages", key));
  return snap.exists() ? { ...DEFAULT_PAGES[key], ...plain(snap.data() as SitePage) } : DEFAULT_PAGES[key];
}

// ----- cabins ----------------------------------------------------------------

/**
 * What the cabin list, filters and map need of a cabin: no long texts or
 * terms, so 150+ cabins stay small in the prerendered state.
 */
export type CabinSummary = Pick<
  Cabin,
  | "slug" | "name" | "location" | "summary" | "category" | "region" | "geo"
  | "sleeps" | "bedrooms" | "bathrooms" | "areaM2" | "priceNight" | "cleaningFee" | "minNights"
>;

/** Fill the catalogue fields that cabins written before them may lack. */
export function normalizeCabin<T extends Partial<Cabin>>(c: T): T & Pick<Cabin, "category" | "region" | "geo"> {
  return {
    ...c,
    category: isCategoryKey(c.category) ? c.category : "",
    region: isRegionKey(c.region) ? c.region : "",
    geo: c.geo && typeof c.geo.lat === "number" && typeof c.geo.lng === "number" ? { lat: c.geo.lat, lng: c.geo.lng } : null,
  };
}

const summaryOf = (c: Cabin): CabinSummary => {
  const n = normalizeCabin(c);
  return {
    slug: n.slug, name: n.name, location: n.location, summary: n.summary,
    category: n.category, region: n.region, geo: n.geo,
    sleeps: n.sleeps ?? null, bedrooms: n.bedrooms ?? null, bathrooms: n.bathrooms ?? null, areaM2: n.areaM2 ?? null,
    priceNight: n.priceNight ?? null, cleaningFee: n.cleaningFee ?? null, minNights: n.minNights || 1,
  };
};

/** Published cabins, sorted by Norwegian name. Covers load per card: loadCover(). */
export async function loadCabins(): Promise<CabinSummary[]> {
  const snap = await getDocs(query(collection(db, "cabins"), where("published", "==", true)));
  const cabins = snap.docs.map((d) => summaryOf(plain(d.data() as Cabin)));
  cabins.sort((a, b) => a.name.nb.localeCompare(b.name.nb, "nb"));
  return cabins;
}

/**
 * A cabin's cover (its first photo), or null. Each card calls it in the
 * browser when it scrolls into view, so a long list costs one read per
 * card actually seen. Cached for the page's lifetime.
 */
const covers = new Map<string, Promise<Photo | null>>();
export function loadCover(slug: string): Promise<Photo | null> {
  let p = covers.get(slug);
  if (!p) {
    p = getDocs(query(collection(db, "cabins", slug, "photos"), orderBy("sort"), limit(1))).then((photos) => {
      const first = photos.docs[0];
      return first ? ({ id: first.id, ...first.data() } as Photo) : null;
    });
    p.catch(() => covers.delete(slug));
    covers.set(slug, p);
  }
  return p;
}

export async function publishedSlugs(): Promise<string[]> {
  const snap = await getDocs(query(collection(db, "cabins"), where("published", "==", true)));
  return snap.docs.map((d) => d.id);
}

/** A published cabin and its photos, or null. */
export async function loadCabin(slug: string): Promise<{ cabin: Cabin; photos: Photo[] } | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  let snap;
  try {
    snap = await getDoc(doc(db, "cabins", slug));
  } catch (err) {
    // Unpublished cabins aren't readable for visitors: treat as not found.
    if ((err as { code?: string })?.code === "permission-denied") return null;
    throw err;
  }
  if (!snap.exists() || !(snap.data() as Cabin).published) return null;
  const photos = await getDocs(query(collection(db, "cabins", slug, "photos"), orderBy("sort")));
  return { cabin: normalizeCabin(plain(snap.data() as Cabin)), photos: photos.docs.map((d) => ({ id: d.id, ...d.data() }) as Photo) };
}

export async function loadFullPhoto(slug: string, photoId: string): Promise<string | null> {
  const snap = await getDoc(doc(db, "cabins", slug, "photoFull", photoId));
  if (!snap.exists()) return null;
  const { mime, data } = snap.data() as { mime: string; data: string };
  return photoSrc(mime, data);
}

export const photoSrc = (mime: string, data: string) => `data:${mime};base64,${data}`;

// ----- guest booking status --------------------------------------------------

export async function loadBookingStatus(id: string): Promise<BookingStatusDoc | null> {
  if (!/^[A-Za-z0-9]{24,64}$/.test(id)) return null;
  const snap = await getDoc(doc(db, "bookingStatus", id));
  return snap.exists() ? (snap.data() as BookingStatusDoc) : null;
}

/** Blank lines split paragraphs; single newlines are kept as line breaks. */
export function paragraphs(text: string | null | undefined): string[][] {
  return String(text || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p.split("\n"));
}

export const lines = (text: string | null | undefined) =>
  String(text || "").split("\n").map((s) => s.trim()).filter(Boolean);
