<script setup lang="ts">
/* Edit one cabin: content, facts, category and map position, prices, the owner's terms, photos, calendar. */
import { computed, nextTick, reactive, ref } from "vue";
import { useRoute } from "vue-router";
import { cabinPhotos, getCabin, listMembers, saveCabin, type MemberRow } from "../../cms/api.ts";
import { session } from "../../cms/session.ts";
import { attempt, notify } from "../../cms/toast.ts";
import { useUnsavedGuard } from "../../cms/guard.ts";
import { useLoad } from "../../cms/useLoad.ts";
import { cabinPath } from "../../routes.ts";
import { CATEGORIES, GEO_BOUNDS, REGIONS } from "../../lib/catalog.ts";
import type { GeoPoint, I18n, OwnedCabin, TermsText } from "../../lib/types.ts";
import I18nInput from "./I18nInput.vue";
import CmsPhotos from "./CmsPhotos.vue";
import CmsCalendar from "./CmsCalendar.vue";

const route = useRoute();
const slug = String(route.params.slug);

type NumKey = "sleeps" | "bedrooms" | "bathrooms" | "areaM2" | "priceNight" | "cleaningFee" | "minNights";
type Form = Omit<OwnedCabin, NumKey | "geo"> & Record<NumKey, string> & { lat: string; lng: string };
const FACTS: { key: NumKey; label: string; lo: number; hi: number }[] = [
  { key: "sleeps", label: "Sengeplasser", lo: 1, hi: 30 },
  { key: "bedrooms", label: "Soverom", lo: 0, hi: 50 },
  { key: "bathrooms", label: "Bad", lo: 0, hi: 50 },
  { key: "areaM2", label: "Areal (m²)", lo: 1, hi: 5000 },
];

const form = ref<Form | null>(null);
let saved: OwnedCabin | null = null;
const members = ref<MemberRow[]>([]);
const saving = ref(false);
type Problem = { id: string; text: string };
const problems = ref<Problem[]>([]);
const problemBox = ref<HTMLElement | null>(null);
const invalid = computed(() => new Set(problems.value.map((p) => p.id)));
const FIELD_ID: Record<NumKey, string> = {
  sleeps: "n-sleeps", bedrooms: "n-bedrooms", bathrooms: "n-bathrooms", areaM2: "n-areaM2",
  priceNight: "p-night", cleaningFee: "p-clean", minNights: "p-min",
};
// Unsaved changes: the form compared with a snapshot taken when it was loaded or saved.
let snapshot = "";
const photosDirty = ref(0);
const dirty = computed(() => !!form.value && (JSON.stringify(form.value) !== snapshot || photosDirty.value > 0));
useUnsavedGuard(() => dirty.value);

const { data, loading, error, reload } = useLoad(async () => {
  const [cabin, photos, list] = await Promise.all([getCabin(slug), cabinPhotos(slug), session.isAdmin ? listMembers() : Promise.resolve([])]);
  members.value = list;
  if (cabin) setForm(cabin);
  return { cabin, photos };
});

const str = (n: number | null) => (n === null || n === undefined ? "" : String(n));
function setForm(c: OwnedCabin) {
  const { updatedAt: _ignored, geo: _geo, ...rest } = c;
  // A JSON copy, not structuredClone: after a save, parts of the cabin are
  // still the form's reactive proxies, which structuredClone refuses.
  const clone = () => JSON.parse(JSON.stringify({ ...rest, geo: c.geo ?? null })) as OwnedCabin;
  saved = clone();
  const { geo: _g, ...copy } = clone();
  form.value = reactive({
    ...copy,
    sleeps: str(c.sleeps), bedrooms: str(c.bedrooms), bathrooms: str(c.bathrooms), areaM2: str(c.areaM2),
    priceNight: str(c.priceNight), cleaningFee: str(c.cleaningFee), minNights: str(c.minNights),
    lat: c.geo ? String(c.geo.lat) : "", lng: c.geo ? String(c.geo.lng) : "",
  }) as Form;
  snapshot = JSON.stringify(form.value);
  problems.value = [];
}

/** Decimal number from a field ("61,63" or "61.63"): null when empty, NaN when not a number. */
function decimal(v: string): number | null {
  const s = v.trim().replace(",", ".");
  if (s === "") return null;
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/** Map position from the two fields: both empty = no position. */
function toGeo(f: Form, errors: Problem[]): GeoPoint | null {
  const lat = decimal(f.lat);
  const lng = decimal(f.lng);
  if (lat === null && lng === null) return null;
  if (lat === null || lng === null) {
    errors.push({ id: lat === null ? "g-lat" : "g-lng", text: "Fyll ut både breddegrad og lengdegrad, eller la begge stå tomme." });
    return null;
  }
  const { minLat, maxLat, minLng, maxLng } = GEO_BOUNDS;
  if (Number.isNaN(lat) || lat < minLat || lat > maxLat) errors.push({ id: "g-lat", text: `Breddegrad må være et tall fra ${minLat} til ${maxLat} (Norge).` });
  if (Number.isNaN(lng) || lng < minLng || lng > maxLng) errors.push({ id: "g-lng", text: `Lengdegrad må være et tall fra ${minLng} til ${maxLng} (Norge).` });
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  return { lat: round(lat), lng: round(lng) };
}

/** Pasting "61.63453, 8.31234" (as copied from Google Maps) into either field fills both. */
function pasteCoords(e: ClipboardEvent) {
  const m = (e.clipboardData?.getData("text") || "").match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m || !form.value) return;
  e.preventDefault();
  form.value.lat = m[1];
  form.value.lng = m[2];
}

/** Whole number from a field: null when empty, NaN when not a whole number. */
function int(v: string): number | null {
  const s = v.trim().replace(/\s/g, "");
  if (s === "") return null;
  return /^\d+$/.test(s) ? Number(s) : NaN;
}

function toCabin(f: Form): { cabin: OwnedCabin; errors: Problem[] } {
  const errors: Problem[] = [];
  const num = (key: NumKey, label: string, lo: number, hi: number, required = false) => {
    const n = int(f[key]);
    if (n === null) {
      if (required) errors.push({ id: FIELD_ID[key], text: `${label} må fylles ut.` });
      return null;
    }
    if (Number.isNaN(n) || n < lo || n > hi) errors.push({ id: FIELD_ID[key], text: `${label} må være et helt tall fra ${lo} til ${hi}.` });
    return n;
  };
  const trimmed = (v: I18n): I18n => ({ nb: v.nb.trim(), en: v.en.trim() });
  if (!f.name.nb.trim()) errors.push({ id: "c-name-nb", text: "Navnet på norsk må fylles ut." });
  const cabin: OwnedCabin = {
    slug: f.slug,
    ownerEmail: f.ownerEmail,
    published: f.published,
    name: trimmed(f.name),
    location: trimmed(f.location),
    summary: trimmed(f.summary),
    description: trimmed(f.description),
    amenities: trimmed(f.amenities),
    sleeps: num("sleeps", "Sengeplasser", 1, 30),
    bedrooms: num("bedrooms", "Soverom", 0, 50),
    bathrooms: num("bathrooms", "Bad", 0, 50),
    areaM2: num("areaM2", "Areal", 1, 5000),
    priceNight: num("priceNight", "Pris per natt", 1, 1_000_000),
    cleaningFee: num("cleaningFee", "Vask", 0, 1_000_000),
    minNights: num("minNights", "Minste antall netter", 1, 28, true) ?? 1,
    terms: f.terms,
    category: f.category,
    region: f.region,
    geo: toGeo(f, errors),
  };
  if (f.published && cabin.priceNight === null) errors.push({ id: "p-night", text: "Sett en pris per natt før hytta publiseres, ellers kan den ikke bookes." });
  return { cabin, errors };
}

function focusField(id: string) {
  const el = document.getElementById(id);
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
  el?.focus({ preventScroll: true });
}

async function save() {
  if (!form.value || !saved) return;
  const { cabin, errors } = toCabin(form.value);
  problems.value = errors;
  if (errors.length) {
    await nextTick();
    problemBox.value?.scrollIntoView({ block: "start", behavior: "smooth" });
    problemBox.value?.focus({ preventScroll: true });
    return;
  }
  saving.value = true;
  const before = saved;
  const result = await attempt(() => saveCabin(cabin, before), null);
  saving.value = false;
  if (result) {
    const bumped = result.terms.version !== before.terms.version;
    setForm(result);
    if (data.value?.cabin) data.value = { ...data.value, cabin: result };
    notify(bumped ? `Lagret. Vilkårene har nå versjon ${result.terms.version}.` : "Lagret.");
  }
}

// ----- the owner's terms ---------------------------------------------------

const TERMS_KEYS: { key: keyof TermsText; label: string }[] = [
  { key: "cancellation", label: "Avbestilling" },
  { key: "deposit", label: "Depositum" },
  { key: "payment", label: "Betaling" },
  { key: "houseRules", label: "Husregler" },
];
const EXAMPLE: { nb: TermsText; en: TermsText } = {
  nb: {
    cancellation: "[EKSEMPEL – tilpass] Avbestilling mer enn 30 dager før ankomst: full refusjon. 14–30 dager før: 50 % refusjon. Mindre enn 14 dager før: ingen refusjon.",
    deposit: "[EKSEMPEL – tilpass] Depositum på 2 000 kr betales innen 7 dager etter bekreftelse og trekkes fra totalprisen.",
    payment: "[EKSEMPEL – tilpass] Du får kontonummeret når bookingen er bekreftet. Resten betales senest 14 dager før ankomst.",
    houseRules: "[EKSEMPEL – tilpass] Ankomst etter kl. 15, avreise innen kl. 12. Ingen røyking innendørs. Husdyr etter avtale. Hytta leveres ryddet og kostet.",
  },
  en: {
    cancellation: "[EXAMPLE – adapt] Cancellation more than 30 days before arrival: full refund. 14–30 days before: 50% refund. Less than 14 days before: no refund.",
    deposit: "[EXAMPLE – adapt] A deposit of NOK 2,000 is due within 7 days of confirmation and is deducted from the total.",
    payment: "[EXAMPLE – adapt] You get the account number once the booking is confirmed. The rest is due no later than 14 days before arrival.",
    houseRules: "[EXAMPLE – adapt] Check-in from 3 pm, check-out by 12 noon. No smoking indoors. Pets by arrangement. Please leave the cabin tidy.",
  },
};
function fillExample() {
  const t = form.value!.terms;
  let filled = 0;
  for (const lang of ["nb", "en"] as const)
    for (const { key } of TERMS_KEYS)
      if (!t[lang][key].trim()) {
        t[lang][key] = EXAMPLE[lang][key];
        filled++;
      }
  notify(filled ? "Eksempeltekst lagt inn i de tomme feltene. Tilpass den før du lagrer." : "Alle vilkårsfeltene har allerede tekst.");
}
const termsChanged = computed(
  () => !!form.value && !!saved && JSON.stringify([form.value.terms.nb, form.value.terms.en]) !== JSON.stringify([saved.terms.nb, saved.terms.en]),
);
const publicUrl = computed(() => `${import.meta.env.BASE_URL.replace(/\/$/, "")}${cabinPath("nb", slug)}`);
</script>

<template>
  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert">
    <p>{{ error }}</p>
    <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="reload">Prøv igjen</button>
  </div>
  <template v-else-if="!data?.cabin || !form">
    <h1 class="cms-title" tabindex="-1">Fant ikke hytta</h1>
    <p>Den finnes ikke, eller du har ikke tilgang til den. <RouterLink to="/cms">Til oversikten</RouterLink></p>
  </template>

  <template v-else>
    <h1 class="cms-title" tabindex="-1">{{ data.cabin.name.nb }}</h1>
    <p class="cms-lead">
      <span :class="['cms-badge', { 'cms-badge--ok': data.cabin.published }]">{{ data.cabin.published ? "publisert" : "ikke publisert" }}</span>
      <a v-if="data.cabin.published" :href="publicUrl" target="_blank" rel="noopener">Se hytta på nettstedet</a>
    </p>
    <nav class="cms-subnav" aria-label="Deler av hytta">
      <a href="#innhold">Innhold</a>
      <a href="#plassering">Kategori og plassering</a>
      <a href="#priser">Priser</a>
      <a href="#vilkar">Vilkår</a>
      <a href="#bilder">Bilder</a>
      <a href="#kalender">Kalender</a>
      <a href="#cms-main">Til toppen</a>
    </nav>

    <form class="cms-form" novalidate @submit.prevent="save">
      <div v-if="problems.length" ref="problemBox" class="cms-notice" role="alert" tabindex="-1">
        <p><strong>Noe må rettes før du kan lagre ({{ problems.length }}):</strong></p>
        <ul><li v-for="p in problems" :key="p.id + p.text"><a :href="`#${p.id}`" @click.prevent="focusField(p.id)">{{ p.text }}</a></li></ul>
      </div>

      <section id="innhold" class="cms-card">
        <h2 class="cms-card__title">Innhold</h2>
        <I18nInput v-model="form.name" label="Navn" :maxlength="120" required field-id="c-name-nb" :invalid="invalid.has('c-name-nb')" />
        <I18nInput v-model="form.location" label="Sted" :maxlength="120" hint="F.eks. «Jotunheimen, 1 100 moh.»" />
        <I18nInput v-model="form.summary" label="Kort beskrivelse" multiline :rows="2" :maxlength="300" hint="Vises på hyttekortet og i søkeresultater. Maks 300 tegn." />
        <I18nInput v-model="form.description" label="Beskrivelse" multiline :rows="8" :maxlength="8000" hint="Tom linje gir nytt avsnitt." />
        <I18nInput v-model="form.amenities" label="Fasiliteter" multiline :rows="5" :maxlength="4000" hint="Én per linje, f.eks. «Vedovn»." />
        <div class="cms-grid">
          <div v-for="f in FACTS" :key="f.key" class="cms-field">
            <label :for="`n-${f.key}`">{{ f.label }}</label>
            <input :id="`n-${f.key}`" v-model="form[f.key]" type="text" inputmode="numeric" :aria-invalid="invalid.has(`n-${f.key}`) || undefined" :aria-describedby="`n-${f.key}-hint`">
            <p :id="`n-${f.key}-hint`" class="cms-hint">{{ f.lo }}–{{ f.hi }}, valgfritt</p>
          </div>
        </div>
      </section>

      <section id="plassering" class="cms-card">
        <h2 class="cms-card__title">Kategori og plassering</h2>
        <p>Kategori og område brukes til filtrene på nettstedet.</p>
        <div class="cms-grid">
          <div class="cms-field">
            <label for="c-category">Kategori</label>
            <select id="c-category" v-model="form.category">
              <option value="">Ikke valgt</option>
              <option v-for="c in CATEGORIES" :key="c.key" :value="c.key">{{ c.name.nb }}</option>
            </select>
          </div>
          <div class="cms-field">
            <label for="c-region">Område</label>
            <select id="c-region" v-model="form.region">
              <option value="">Ikke valgt</option>
              <option v-for="r in REGIONS" :key="r.key" :value="r.key">{{ r.name.nb }}</option>
            </select>
          </div>
        </div>
        <fieldset class="cms-pair">
          <legend>Koordinater (valgfritt)</legend>
          <div class="cms-field">
            <label for="g-lat">Breddegrad</label>
            <input id="g-lat" v-model="form.lat" type="text" inputmode="decimal" :aria-invalid="invalid.has('g-lat') || undefined" placeholder="61.6345" aria-describedby="g-hint" @paste="pasteCoords">
          </div>
          <div class="cms-field">
            <label for="g-lng">Lengdegrad</label>
            <input id="g-lng" v-model="form.lng" type="text" inputmode="decimal" :aria-invalid="invalid.has('g-lng') || undefined" placeholder="8.3123" aria-describedby="g-hint" @paste="pasteCoords">
          </div>
          <p id="g-hint" class="cms-hint">Høyreklikk på hytta i Google Maps eller norgeskart.no og kopier koordinatene. Limer du inn begge tallene i ett felt, fordeles de automatisk. De vises ikke på siden, men er synlige for søkemotorer i sidens kildekode. La begge stå tomme for å holde plasseringen privat.</p>
        </fieldset>
      </section>

      <section id="priser" class="cms-card">
        <h2 class="cms-card__title">Priser og opphold</h2>
        <div class="cms-grid">
          <div class="cms-field">
            <label for="p-night">Pris per natt (kr)</label>
            <input id="p-night" v-model="form.priceNight" type="text" inputmode="numeric" :aria-invalid="invalid.has('p-night') || undefined" aria-describedby="p-night-hint">
            <p id="p-night-hint" class="cms-hint">Uten pris kan hytta ikke bookes på nett.</p>
          </div>
          <div class="cms-field">
            <label for="p-clean">Vask (kr, valgfritt)</label>
            <input id="p-clean" v-model="form.cleaningFee" type="text" inputmode="numeric" :aria-invalid="invalid.has('p-clean') || undefined">
          </div>
          <div class="cms-field">
            <label for="p-min">Minste antall netter</label>
            <input id="p-min" v-model="form.minNights" type="text" inputmode="numeric" :aria-invalid="invalid.has('p-min') || undefined" aria-describedby="p-min-hint">
            <p id="p-min-hint" class="cms-hint">1–28</p>
          </div>
        </div>
      </section>

      <section id="vilkar" class="cms-card">
        <h2 class="cms-card__title">Dine vilkår (versjon {{ form.terms.version }})</h2>
        <p>Vilkårene er dine, som utleier. Gjesten må godta dem for å sende en bookingforespørsel, og bookingen lagrer hvilken versjon de godtok. Endrer du teksten, får vilkårene nytt versjonsnummer når du lagrer.</p>
        <div class="cms-warning">
          <p><strong>Eksempeltekst, ikke juridisk rådgivning.</strong> Malen er bare et utgangspunkt. Du er selv ansvarlig for at vilkårene passer for deg og følger loven. Fjern «[EKSEMPEL – tilpass]» når teksten er din.</p>
          <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="fillExample">Fyll tomme felt med eksempel</button>
        </div>
        <p v-if="termsChanged" class="cms-hint" role="status">Vilkårene er endret og får versjon {{ form.terms.version + 1 }} når du lagrer.</p>
        <fieldset v-for="{ key, label } in TERMS_KEYS" :key="key" class="cms-pair">
          <legend>{{ label }}</legend>
          <div class="cms-field">
            <label :for="`t-${key}-nb`">Norsk</label>
            <textarea :id="`t-${key}-nb`" v-model="form.terms.nb[key]" lang="nb" rows="4" maxlength="3000" />
          </div>
          <div class="cms-field">
            <label :for="`t-${key}-en`">Engelsk</label>
            <textarea :id="`t-${key}-en`" v-model="form.terms.en[key]" lang="en" rows="4" maxlength="3000" />
          </div>
          <p v-if="key === 'payment'" class="cms-hint">Denne teksten er synlig for alle på hyttesiden. Ikke skriv kontonummeret her: legg det inn under <RouterLink to="/cms/betaling">Betaling</RouterLink>, så får gjesten det når du bekrefter.</p>
        </fieldset>
      </section>

      <section class="cms-card">
        <h2 class="cms-card__title">Publisering</h2>
        <div class="cms-field cms-field--check">
          <input id="c-published" v-model="form.published" type="checkbox">
          <label for="c-published">Publisert: hytta vises på nettstedet og kan bookes</label>
        </div>
        <div v-if="session.isAdmin" class="cms-field">
          <label for="c-owner">Eier</label>
          <select id="c-owner" v-model="form.ownerEmail" aria-describedby="c-owner-hint">
            <option v-for="m in members" :key="m.email" :value="m.email">{{ m.name ? `${m.name} (${m.email})` : m.email }}</option>
          </select>
          <p id="c-owner-hint" class="cms-hint">Bookinger som allerede finnes, beholder den gamle eieren.</p>
        </div>
      </section>

      <div class="cms-savebar">
        <button class="cms-button" type="submit" :disabled="saving">{{ saving ? "Lagrer …" : "Lagre endringer" }}</button>
        <p v-if="problems.length" class="cms-savebar__msg cms-savebar__msg--error" role="status">
          <a href="#" @click.prevent="problemBox?.scrollIntoView({ block: 'start', behavior: 'smooth' }); problemBox?.focus({ preventScroll: true })">{{ problems.length }} feil må rettes</a>
        </p>
        <p v-else-if="dirty" class="cms-savebar__msg" role="status">Ulagrede endringer</p>
        <p v-else class="cms-savebar__msg cms-savebar__msg--quiet">Alt er lagret</p>
      </div>
    </form>

    <CmsPhotos id="bilder" :slug="slug" @dirty="photosDirty = $event" :initial="data.photos" :cabin-name="data.cabin.name.nb" />
    <CmsCalendar id="kalender" :slug="slug" />
  </template>
</template>
