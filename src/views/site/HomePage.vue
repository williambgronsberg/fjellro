<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { useLang } from "../../composables/useLang.ts";
import { CATEGORIES, REGIONS } from "../../lib/catalog.ts";
import { DATE_PARAMS, countBy, featured, representatives, toQuery } from "../../lib/browse.ts";
import { DEFAULT_PAGES, loadCabins, loadPage, useAsyncData } from "../../lib/data.ts";
import { isoFromDay, todayOslo } from "../../lib/core.ts";
import { pick, routeName } from "../../lib/i18n.ts";
import { SITE_NAME, usePageMeta, usePageUrls } from "../../lib/seo.ts";
import CabinGrid from "../../components/CabinGrid.vue";
import CategoryTile from "../../components/CategoryTile.vue";
import HeroScene from "../../components/HeroScene.vue";
import LoadState from "../../components/LoadState.vue";
import ProseText from "../../components/ProseText.vue";
import RegionMap from "../../components/RegionMap.vue";
import "../../styles/home.css";

const { lang, s, t } = useLang();
const { data } = useAsyncData("page:home", () => loadPage("home"));
const cabins = useAsyncData("cabins", loadCabins);
const page = computed(() => data.value || DEFAULT_PAGES.home);
const title = computed(() => pick(page.value.title, lang.value));
const lead = computed(() => pick(page.value.lead, lang.value));
const body = computed(() => pick(page.value.body, lang.value));
const other = (l: string) => (l !== lang.value ? l : undefined);

const list = computed(() => cabins.data.value || []);
const picks = computed(() => featured(list.value));
const reps = computed(() => representatives(list.value));
const categoryCounts = computed(() => countBy<string>(list.value, "category"));
const regionCounts = computed(() => countBy<string>(list.value, "region"));

// ----- search -----------------------------------------------------------
const router = useRouter();
const region = ref("");
const arrival = ref("");
const departure = ref("");
const guests = ref("");
const today = ref("");
const searchError = ref("");
const regionOptions = computed(() => REGIONS.map((r) => ({ key: r.key, name: pick(r.name, lang.value) })));
const addDay = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
const departureMin = computed(() => (arrival.value ? addDay(arrival.value) : today.value ? addDay(today.value) : undefined));
onMounted(() => {
  // The Oslo calendar date, in the browser only so the prerendered HTML stays the same for everyone.
  today.value = isoFromDay(todayOslo());
});
function onArrival() {
  searchError.value = "";
  if (arrival.value && departure.value && departure.value <= arrival.value) departure.value = "";
}
function search() {
  searchError.value = "";
  if (Boolean(arrival.value) !== Boolean(departure.value)) {
    searchError.value = s.value.search.dateBoth;
    return;
  }
  if (arrival.value && departure.value <= arrival.value) {
    searchError.value = s.value.search.dateOrder;
    return;
  }
  const query: Record<string, string> = toQuery({ region: region.value as never, guests: guests.value ? Number(guests.value) : (undefined as never) }, lang.value);
  if (arrival.value) {
    query[DATE_PARAMS[lang.value].arrival] = arrival.value;
    query[DATE_PARAMS[lang.value].departure] = departure.value;
  }
  router.push({ name: routeName("cabins", lang.value), query });
}

const urls = usePageUrls();
usePageMeta({
  title: () => s.value.siteTitle,
  description: () => s.value.siteDescription,
  // Only facts the site itself states: no contact details or organisation are invented here.
  structuredData: () => ({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    description: s.value.siteDescription,
    inLanguage: lang.value === "en" ? "en" : "nb",
    ...(urls.value ? { url: urls.value[lang.value] } : {}),
  }),
});
</script>

<template>
  <HeroScene
    :eyebrow="s.hero.eyebrow"
    :title="title.text"
    :title-lang="other(title.lang)"
    :lead="lead.text"
    :cta="s.hero.cta"
    cta-href="#hytter"
  />

  <section class="search-band" aria-labelledby="search-title">
    <div class="section__inner">
      <form class="search-card" novalidate @submit.prevent="search">
        <h2 id="search-title" class="search-card__title">{{ s.search.title }}</h2>
        <div class="search-card__fields">
          <div class="search-field search-field--region">
            <label for="s-region">{{ s.search.region }}</label>
            <select id="s-region" v-model="region" name="region">
              <option value="">{{ s.search.anyRegion }}</option>
              <option v-for="r in regionOptions" :key="r.key" :value="r.key" :lang="r.name.lang !== lang ? r.name.lang : undefined">{{ r.name.text }}</option>
            </select>
          </div>
          <div class="search-field">
            <label for="s-arrival">{{ s.search.arrival }}</label>
            <input id="s-arrival" v-model="arrival" type="date" name="arrival" :min="today || undefined" @change="onArrival">
          </div>
          <div class="search-field">
            <label for="s-departure">{{ s.search.departure }}</label>
            <input id="s-departure" v-model="departure" type="date" name="departure" :min="departureMin" @change="searchError = ''">
          </div>
          <div class="search-field">
            <label for="s-guests">{{ s.search.guests }}</label>
            <select id="s-guests" v-model="guests" name="guests">
              <option value="">{{ s.search.anyGuests }}</option>
              <option v-for="n in 12" :key="n" :value="String(n)">{{ s.search.guestsOption(n) }}</option>
            </select>
          </div>
          <button class="button search-card__submit" type="submit">{{ s.search.submit }}</button>
        </div>
        <p v-if="searchError" class="search-card__error" role="alert">{{ searchError }}</p>
      </form>
    </div>
  </section>

  <section id="hytter" class="section section--dark on-dark section--after-search" aria-labelledby="hytter-title">
    <div class="section__inner">
      <header class="section__head">
        <h2 id="hytter-title" class="section__title">{{ t.home.featuredTitle }}</h2>
        <p class="section__lead">{{ t.home.featuredLead }}</p>
      </header>
      <div v-if="body.text" class="prose prose--on-dark" :lang="other(body.lang)"><ProseText :text="body.text" /></div>
      <CabinGrid v-if="picks.length" :cabins="picks" heading-level="h3" :paged="false" />
      <p v-else-if="cabins.data.value" class="empty">{{ t.noCabins }}</p>
      <LoadState v-else :pending="cabins.pending.value" :error="cabins.error.value" @retry="cabins.reload" />
      <p v-if="list.length" class="section__more">
        <RouterLink class="button" :to="{ name: routeName('cabins', lang) }">{{ t.home.seeAll(list.length) }}</RouterLink>
      </p>
    </div>
  </section>

  <section class="section how" aria-labelledby="how-title">
    <div class="section__inner">
      <header class="section__head">
        <h2 id="how-title" class="section__title">{{ s.how.title }}</h2>
        <p class="section__lead">{{ s.how.lead }}</p>
      </header>
      <ol class="how__steps">
        <li v-for="(step, i) in s.how.steps" :key="i" class="how__step">
          <span class="how__num" aria-hidden="true">{{ i + 1 }}</span>
          <h3 class="how__title">{{ step.title }}</h3>
          <p>{{ step.text }}</p>
        </li>
      </ol>
    </div>
  </section>

  <section v-if="list.length" class="section section--deep on-dark" aria-labelledby="kategorier-title">
    <div class="section__inner">
      <header class="section__head">
        <h2 id="kategorier-title" class="section__title">{{ t.home.categoriesTitle }}</h2>
        <p class="section__lead">{{ t.home.categoriesLead }}</p>
      </header>
      <ul class="tiles">
        <CategoryTile
          v-for="(c, i) in CATEGORIES"
          :key="c.key"
          :category="c"
          :count="categoryCounts.get(c.key) || 0"
          :cabin="reps.get(c.key)"
          :large="i === 0"
        />
      </ul>
    </div>
  </section>

  <section v-if="list.length" class="section section--dark on-dark" aria-labelledby="omrader-title">
    <div class="section__inner">
      <header class="section__head">
        <h2 id="omrader-title" class="section__title">{{ t.home.regionsTitle }}</h2>
        <p class="section__lead">{{ t.home.regionsLead }} <span class="visually-hidden">{{ t.home.regionsMap }}</span></p>
      </header>
      <RegionMap :counts="regionCounts" />
    </div>
  </section>

  <section class="section owners" aria-labelledby="owners-title">
    <div class="section__inner owners__card on-dark">
      <div>
        <h2 id="owners-title" class="section__title">{{ s.owners.title }}</h2>
        <p class="owners__text">{{ s.owners.text }}</p>
      </div>
      <p class="owners__actions">
        <RouterLink class="button" :to="{ name: routeName('contact', lang) }">{{ s.owners.contact }}</RouterLink>
        <RouterLink class="button button--ghost" to="/cms">{{ s.owners.login }}</RouterLink>
      </p>
    </div>
  </section>
</template>
