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
import { featuresOf } from "./browse.ts";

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
    lead: { nb: "Langt fra alt annet. Finn hytta som passer deg, og book direkte hos eieren.", en: "Far from everything else. Find the cabin that suits you and book directly with the owner." },
    body: { nb: "", en: "" },
  },
  about: {
    title: { nb: "Om Fjellro", en: "About Fjellro" },
    lead: {
      nb: "Hytter i fjellet, ved kysten og ved vannene, samlet på ett sted. Hver hytte har sin egen eier.",
      en: "Cabins in the mountains, by the coast and by the lakes, gathered in one place. Each cabin has its own owner.",
    },
    body: {
      nb: `## Hva Fjellro er
Fjellro er et nettsted der du finner hytter i Norge og sender en bookingforespørsel direkte til eieren. Du trenger ikke lage konto.

## Slik fungerer det
- Du finner en hytte og velger datoer i kalenderen.
- Du sender en forespørsel med navn, e-post og telefon.
- Eieren svarer innen 72 timer. Så lenge forespørselen venter, holdes datoene for deg.
- Betalingen skjer utenfor nettstedet, som avtalt med eieren.

## Direkte hos eieren
Avtalen om oppholdet gjør du med eieren av hytta. Hver eier skriver sine egne vilkår for avbestilling, depositum, betaling og husregler, og du ser dem på hyttesiden før du sender forespørselen.

## Har du en hytte?
Eiere administrerer sin egen hytte i en enkel adminside. Nye eiere inviteres, så ta kontakt via kontaktsiden.`,
      en: `## What Fjellro is
Fjellro is a website where you find cabins in Norway and send a booking request straight to the owner. You don't need an account.

## How it works
- You find a cabin and pick your dates in the calendar.
- You send a request with your name, email and phone.
- The owner replies within 72 hours. While the request waits, the dates are held for you.
- Payment happens outside the site, as agreed with the owner.

## Directly with the owner
Your agreement for the stay is with the owner of the cabin. Each owner writes their own terms for cancellation, deposit, payment and house rules, and you can read them on the cabin page before you send a request.

## Have a cabin?
Owners manage their own cabin in a simple admin. New owners are invited, so get in touch through the contact page.`,
    },
  },
  contact: {
    title: { nb: "Kontakt", en: "Contact" },
    lead: { nb: "Hver hytte har sin egen eier, og det er eieren du snakker med om oppholdet.", en: "Each cabin has its own owner, and the owner is who you talk to about your stay." },
    body: {
      nb: `## Spørsmål om en hytte før du booker
Send en forespørsel fra hyttesiden. Skriv spørsmålet ditt i meldingsfeltet, så svarer eieren sammen med svaret på forespørselen, vanligvis innen 72 timer. Du forplikter deg ikke til noe før eieren har bekreftet.

## Har du allerede sendt en forespørsel?
Åpne statuslenken du fikk da du sendte forespørselen. Der ser du om eieren har svart, og hva som skjer videre. Eieren kontakter deg på e-posten du oppga, så sjekk også søppelpost. Svar på e-posten fra eieren hvis du har spørsmål om oppholdet.

Har du mistet statuslenken, ber du eieren sende den på nytt.

## Hytteeier, eller vil du leie ut en hytte?
Nye eiere inviteres av administrator av Fjellro. Er du allerede eier, logger du inn via «For hytteeiere» nederst på siden.`,
      en: `## A question about a cabin before you book
Send a request from the cabin page. Write your question in the message field, and the owner will answer it together with the reply to your request, usually within 72 hours. You are not committed to anything until the owner has confirmed.

## Already sent a request?
Open the status link you got when you sent the request. It shows whether the owner has replied and what happens next. The owner contacts you at the email address you gave, so check your spam folder too. Reply to the owner's email if you have questions about the stay.

If you have lost the status link, ask the owner to send it again.

## Cabin owner, or want to rent out a cabin?
New owners are invited by the administrator of Fjellro. If you are already an owner, sign in through "For cabin owners" at the bottom of the page.`,
    },
  },
  privacy: {
    title: { nb: "Personvern", en: "Privacy" },
    lead: { nb: "Utkast – ikke godkjent ennå", en: "Draft – not yet approved" },
    body: {
      nb: `Dette er et utkast til personvernerklæring og er ikke juridisk gjennomgått. Felt i [hakeparenteser] må fylles ut av William før teksten publiseres.

## Hvem er behandlingsansvarlig
[Fylles ut: navn, organisasjonsnummer og kontaktinformasjon til den som er behandlingsansvarlig for Fjellro. Avklar også om hver hytteeier er egen behandlingsansvarlig for opplysningene i sine egne forespørsler.]

## Hvilke opplysninger vi samler inn
Når du sender en bookingforespørsel, lagrer vi:
- navn, e-postadresse og telefonnummer
- datoene du ønsker, antall gjester og en eventuell melding til eieren

Vi ber ikke om andre opplysninger, og du trenger ikke lage konto.

## Hvorfor
Opplysningene brukes til å behandle forespørselen din: eieren skal kunne svare deg, bekrefte eller avslå, og avtale betaling og opphold med deg.

## Hvem får se dem
Eieren av hytta du ber om, og administratoren av Fjellro. Andre får ikke tilgang. Eieren kan sende e-post til deg fra sitt eget e-postprogram.

## Hvor de lagres
Opplysningene lagres hos Google Firebase (Cloud Firestore) på et sted i EU. Google er databehandler. Hver forespørsel får en privat statuslenke med en tilfeldig nøkkel. Alle som har lenken kan se forespørselen, så ikke del den.

## Beskyttelse mot misbruk
Nettstedet bruker Google reCAPTCHA (Firebase App Check) for å holde automatiserte forespørsler ute. Da kan Google behandle opplysninger om nettleseren og enheten din.

## Informasjonskapsler og sporing
Nettstedet bruker ingen sporings- eller analyseinformasjonskapsler. Eiere og administrator som logger inn, får en påloggingsøkt i nettleseren fra Firebase Auth. Gjester får ingen. [William avklarer om det trengs en egen samtykkeløsning.]

## Hvor lenge vi lagrer dem
[Fylles ut: lagringstid for bookingforespørsler og e-postutkast, og hvem som sletter dem. En ventende forespørsel som ikke besvares, utløper etter 72 timer, men opplysningene slettes ikke automatisk.]

## Dine rettigheter
Du kan be om innsyn i opplysningene vi har om deg, be om å få dem rettet eller slettet, og be om begrenset behandling. Send en henvendelse til [fylles ut: kontakt-e-post for personvernspørsmål]. Du kan også klage til Datatilsynet.`,
      en: `This is a draft privacy notice and has not been legally reviewed. Fields in [square brackets] must be filled in by William before the text is published.

## Who is the data controller
[To be filled in: name, organisation number and contact details of the data controller for Fjellro. Also decide whether each cabin owner is a separate controller for the data in their own requests.]

## What we collect
When you send a booking request, we store:
- your name, email address and phone number
- the dates you want, the number of guests and any message to the owner

We don't ask for anything else, and you don't need an account.

## Why
The data is used to handle your request: so the owner can reply, confirm or decline, and agree payment and the stay with you.

## Who sees it
The owner of the cabin you are asking about, and the administrator of Fjellro. Nobody else has access. The owner may email you from their own mail program.

## Where it is stored
The data is stored with Google Firebase (Cloud Firestore) in the EU. Google is a data processor. Each request gets a private status link with a random key. Anyone with the link can see the request, so don't share it.

## Protection against abuse
The site uses Google reCAPTCHA (Firebase App Check) to keep automated requests out. Google may then process information about your browser and device.

## Cookies and tracking
The site uses no tracking or analytics cookies. Owners and the administrator who sign in get a sign-in session in the browser from Firebase Auth. Guests get none. [William decides whether a separate consent solution is needed.]

## How long we keep it
[To be filled in: how long booking requests and email drafts are kept, and who deletes them. A pending request that isn't answered lapses after 72 hours, but the data is not deleted automatically.]

## Your rights
You can ask to see the data we hold about you, ask for it to be corrected or deleted, and ask for restricted processing. Send your request to [to be filled in: contact email for privacy questions]. You can also complain to the Norwegian Data Protection Authority (Datatilsynet).`,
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
> & {
  /** Feature keys found in the amenities and description (see browse.ts), so search can match them without carrying the texts. */
  features?: string[];
};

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
    features: featuresOf(n),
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
  return { cabin: normalizeCabin(plain(snap.data() as Cabin)), photos: leanPhotos(photos.docs.map((d) => ({ id: d.id, ...d.data() }) as Photo)) };
}

/**
 * In the prerender, keep only the first photo's thumbnail: it is the main
 * image at first paint. Every thumbnail in the state would otherwise be in
 * the HTML twice (in vite-ssg's state and as <img src>), about 50 KB each.
 * The prerendered markup is rendered from this same lean list, so the
 * browser's first render matches it; useAsyncData then reloads the cabin
 * in the browser and the other thumbnails appear (CabinGallery shows a
 * placeholder until then).
 */
function leanPhotos(photos: Photo[]): Photo[] {
  return import.meta.env.SSR ? photos.map((p, i) => (i === 0 ? p : { ...p, thumb: "" })) : photos;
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
