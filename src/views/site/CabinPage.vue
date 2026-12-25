<script setup lang="ts">
/* One cabin: photos, description, facts, the owner's terms, calendar and booking. */
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { categoryOf, regionOf } from "../../lib/catalog.ts";
import { DATE_PARAMS, toQuery } from "../../lib/browse.ts";
import { dayFromIso, formatNok, minNightsOf, quote } from "../../lib/core.ts";
import { lines, loadCabin, useAsyncData } from "../../lib/data.ts";
import { pick, routeName } from "../../lib/i18n.ts";
import { usePageMeta, usePageUrls } from "../../lib/seo.ts";
import { useAllCabins } from "../../composables/useAllCabins.ts";
import BookingBar from "../../components/BookingBar.vue";
import BookingCta from "../../components/BookingCta.vue";
import BookingDialog from "../../components/BookingDialog.vue";
import BookingPrice from "../../components/BookingPrice.vue";
import CabinGallery from "../../components/CabinGallery.vue";
import FactsList from "../../components/FactsList.vue";
import LoadState from "../../components/LoadState.vue";
import CabinGrid from "../../components/CabinGrid.vue";
import ProseText from "../../components/ProseText.vue";
import TermsSection from "../../components/TermsSection.vue";

const route = useRoute();
const slug = String(route.params.slug || "");
const { lang, t } = useLang();
// undefined = not loaded yet, null = no such published cabin
const { data, pending, error, reload } = useAsyncData(`cabin:${slug}`, () => loadCabin(slug));
const loaded = computed(() => !pending.value && !error.value);
const cabin = computed(() => data.value?.cabin);
const name = computed(() => pick(cabin.value?.name, lang.value));
const summary = computed(() => pick(cabin.value?.summary, lang.value));
const location = computed(() => pick(cabin.value?.location, lang.value));
const description = computed(() => pick(cabin.value?.description, lang.value));
const amenities = computed(() => pick(cabin.value?.amenities, lang.value));
const category = computed(() => categoryOf(cabin.value?.category));
const region = computed(() => regionOf(cabin.value?.region));
const categoryName = computed(() => (category.value ? pick(category.value.name, lang.value) : null));
const regionName = computed(() => (region.value ? pick(region.value.name, lang.value) : null));
const listTo = (q: Parameters<typeof toQuery>[0]) => ({ name: routeName("cabins", lang.value), query: toQuery(q, lang.value) });

// "More cabins": same area first, then same category; fetched in the browser only.
const all = useAllCabins();
const related = computed(() => {
  const c = cabin.value;
  if (!c || !all.value) return { title: "", cabins: [], to: null as ReturnType<typeof listTo> | null, label: "" };
  const others = all.value.filter((x) => x.slug !== c.slug);
  const sameRegion = c.region ? others.filter((x) => x.region === c.region) : [];
  if (sameRegion.length) return { title: t.value.cabinPage.moreIn(regionName.value?.text || ""), cabins: sameRegion.slice(0, 3), to: listTo({ region: c.region }), label: t.value.cabinPage.seeMoreIn(regionName.value?.text || "") };
  const sameCategory = c.category ? others.filter((x) => x.category === c.category) : [];
  return { title: t.value.cabinPage.moreLike(categoryName.value?.text || ""), cabins: sameCategory.slice(0, 3), to: c.category ? listTo({ category: c.category }) : null, label: t.value.cabinPage.seeMore };
});

// The stay picked in the calendar (BookingDialog reports it), for the sticky summary and the mobile bar.
const stay = ref<{ checkIn: number | null; checkOut: number | null }>({ checkIn: null, checkOut: null });
const stayQuote = computed(() => (cabin.value && stay.value.checkIn !== null && stay.value.checkOut !== null ? quote(cabin.value, stay.value.checkIn, stay.value.checkOut) : null));
const bookable = computed(() => Number.isInteger(cabin.value?.priceNight));

// Contract: ?ankomst=&avreise=&gjester= (en: arrival, departure, guests), ISO dates. The calendar checks that the stay is free.
const query = computed(() => {
  const names = DATE_PARAMS[lang.value];
  const one = (k: string) => {
    const v = route.query[k];
    return typeof v === "string" ? v : Array.isArray(v) && typeof v[0] === "string" ? v[0] : "";
  };
  const checkIn = dayFromIso(one(names.arrival));
  const checkOut = dayFromIso(one(names.departure));
  const guests = Number.parseInt(one(names.guests), 10);
  return {
    stay: checkIn !== null && checkOut !== null && checkOut > checkIn ? { checkIn, checkOut } : null,
    guests: Number.isInteger(guests) && guests > 0 ? guests : null,
  };
});

// The booking card is open when the URL ends in #booking, so Back closes it and the link can be shared.
const router = useRouter();
const mounted = ref(false);
onMounted(() => (mounted.value = true));
const booking = computed(() => mounted.value && route.hash === "#booking");
function closeBooking() {
  if (route.hash !== "#booking") return;
  const [path] = route.fullPath.split("#");
  // Opened from this page: step back, so no extra history entry is left behind.
  if (window.history.state?.back === path) router.back();
  else void router.replace({ query: route.query, hash: "" });
}
const other = (l: string) => (l !== lang.value ? l : undefined);

useHead({
  meta: [{ name: "robots", content: () => (loaded.value && !cabin.value ? "noindex" : undefined) }],
});
// Search snippet: the owner's summary, or one built from the cabin's facts.
const metaDescription = computed(() => {
  const c = cabin.value;
  if (!c) return undefined;
  return summary.value.text || t.value.seo.cabinFallback({
    name: name.value.text,
    location: location.value.text,
    category: categoryName.value?.text || "",
    region: regionName.value?.text || "",
    sleeps: c.sleeps,
    price: Number.isInteger(c.priceNight) && (c.priceNight as number) > 0 ? formatNok(c.priceNight as number, lang.value) : "",
  });
});
const urls = usePageUrls(() => Boolean(cabin.value));
// schema.org LodgingBusiness: only what the owner has entered. No photo: they live in Firestore, not at a public URL.
const structuredData = computed(() => {
  const c = cabin.value;
  if (!c) return null;
  const price = Number.isInteger(c.priceNight) && (c.priceNight as number) > 0 ? (c.priceNight as number) : null;
  const n = (v: number | null | undefined) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : undefined);
  const url = urls.value?.[lang.value];
  return {
    "@context": "https://schema.org",
    "@type": "LodgingBusiness",
    name: name.value.text,
    description: metaDescription.value,
    ...(url ? { url, "@id": `${url}#cabin` } : {}),
    address: {
      "@type": "PostalAddress",
      ...(location.value.text ? { addressLocality: location.value.text } : {}),
      ...(regionName.value?.text ? { addressRegion: regionName.value.text } : {}),
      addressCountry: "NO",
    },
    ...(c.geo ? { geo: { "@type": "GeoCoordinates", latitude: c.geo.lat, longitude: c.geo.lng } } : {}),
    ...(n(c.bedrooms) ? { numberOfRooms: n(c.bedrooms) } : {}),
    containsPlace: {
      "@type": "Accommodation",
      name: name.value.text,
      ...(n(c.sleeps) ? { occupancy: { "@type": "QuantitativeValue", maxValue: n(c.sleeps) } } : {}),
      ...(n(c.bedrooms) ? { numberOfBedrooms: n(c.bedrooms) } : {}),
      ...(n(c.bathrooms) ? { numberOfBathroomsTotal: n(c.bathrooms) } : {}),
      ...(n(c.areaM2) ? { floorSize: { "@type": "QuantitativeValue", value: n(c.areaM2), unitCode: "MTK" } } : {}),
    },
    ...(price
      ? {
          priceRange: t.value.seo.priceRange(formatNok(price, lang.value)),
          currenciesAccepted: "NOK",
          makesOffer: {
            "@type": "Offer",
            priceCurrency: "NOK",
            price,
            priceSpecification: { "@type": "UnitPriceSpecification", price, priceCurrency: "NOK", unitCode: "DAY", unitText: lang.value === "en" ? "per night" : "per natt" },
            ...(url ? { url } : {}),
          },
        }
      : {}),
  };
});
usePageMeta({
  title: () => (cabin.value ? `${name.value.text} – Fjellro` : "Fjellro"),
  description: metaDescription,
  indexable: () => Boolean(cabin.value),
  structuredData,
});
</script>

<template>
  <div class="section__inner cabin">
    <p class="breadcrumb"><RouterLink :to="{ name: routeName('cabins', lang) }">← {{ t.allCabins }}</RouterLink></p>

    <template v-if="cabin && data">
      <header class="cabin__header">
        <p v-if="categoryName || regionName" class="cabin__labels">
          <RouterLink v-if="categoryName" :class="['label-link', `cat--${cabin.category}`]" :to="listTo({ category: cabin.category })" :lang="other(categoryName.lang)"><i class="swatch" aria-hidden="true" />{{ categoryName.text }}</RouterLink>
          <RouterLink v-if="regionName" class="label-link" :to="listTo({ region: cabin.region })" :lang="other(regionName.lang)">{{ regionName.text }}</RouterLink>
        </p>
        <h1 class="page-title" :lang="other(name.lang)">{{ name.text }}</h1>
        <p v-if="location.text" class="cabin__location" :lang="other(location.lang)">{{ location.text }}</p>
      </header>

      <CabinGallery :slug="cabin.slug" :name="name.text" :photos="data.photos" :lang="lang" />

      <div class="cabin__layout">
        <div class="cabin__main">
          <p v-if="summary.text" class="page-lead" :lang="other(summary.lang)">{{ summary.text }}</p>
          <div class="prose" :lang="other(description.lang)"><ProseText :text="description.text" /></div>
          <template v-if="amenities.text">
            <h2 class="subhead">{{ t.amenities }}</h2>
            <ul class="amenities" :lang="other(amenities.lang)">
              <li v-for="a in lines(amenities.text)" :key="a">{{ a }}</li>
            </ul>
          </template>
          <TermsSection id="vilkar" :terms="cabin.terms" :lang="lang" />
        </div>
        <aside class="cabin__aside" aria-labelledby="facts-title">
          <h2 id="facts-title" class="subhead">{{ t.facts }}</h2>
          <FactsList :cabin="cabin" stacked />
          <p v-if="bookable" class="cabin__price">
            <strong>{{ formatNok(cabin.priceNight as number, lang) }}</strong> {{ t.perNight }}
          </p>
          <p class="muted cabin__min">{{ t.minNights(minNightsOf(cabin)) }}</p>
          <p v-if="!bookable">{{ t.form.noPrice }}</p>
          <div v-if="bookable" class="cabin__summary">
            <BookingPrice :cabin="cabin" :lang="lang" :quote="stayQuote" />
            <p><BookingCta :lang="lang" :has-stay="stayQuote !== null" /></p>
          </div>
        </aside>
      </div>

      <BookingDialog v-if="bookable" :open="booking" :cabin="cabin" :name="name.text" :lang="lang" :initial="query.stay" :initial-guests="query.guests" @close="closeBooking" @stay="stay = $event" @stale="reload" />
      <BookingBar v-if="bookable" :cabin="cabin" :lang="lang" :quote="stayQuote" />

      <section v-if="related.cabins.length" class="more" aria-labelledby="more-title">
        <h2 id="more-title" class="more__title">{{ related.title }}</h2>
        <CabinGrid :cabins="related.cabins" heading-level="h3" :paged="false" />
        <p v-if="related.to"><RouterLink class="button button--ghost" :to="related.to">{{ related.label }}</RouterLink></p>
      </section>
    </template>

    <template v-else-if="loaded">
      <h1 class="page-title">Fjellro</h1>
      <p class="page-lead">{{ t.cabinNotFound }}</p>
      <p><RouterLink class="button" :to="{ name: routeName('cabins', lang) }">{{ t.allCabins }}</RouterLink></p>
    </template>

    <LoadState v-else :pending="pending" :error="error" @retry="reload" />
  </div>
</template>
