<script setup lang="ts">
/* One cabin: photos, description, facts, the owner's terms, calendar and booking. */
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { categoryOf, regionOf } from "../../lib/catalog.ts";
import { toQuery } from "../../lib/browse.ts";
import { formatNok, minNightsOf } from "../../lib/core.ts";
import { lines, loadCabin, useAsyncData } from "../../lib/data.ts";
import { pick, routeName } from "../../lib/i18n.ts";
import { useAllCabins } from "../../composables/useAllCabins.ts";
import BookingPanel from "../../components/BookingPanel.vue";
import CabinGallery from "../../components/CabinGallery.vue";
import FactsList from "../../components/FactsList.vue";
import LoadState from "../../components/LoadState.vue";
import CabinGrid from "../../components/CabinGrid.vue";
import LocatorMap from "../../components/LocatorMap.vue";
import ProseText from "../../components/ProseText.vue";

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
const other = (l: string) => (l !== lang.value ? l : undefined);

useHead({
  title: () => (cabin.value ? `${name.value.text} – Fjellro` : "Fjellro"),
  meta: [
    { name: "description", content: () => summary.value.text || undefined },
    { name: "robots", content: () => (loaded.value && !cabin.value ? "noindex" : undefined) },
  ],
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
        </div>
        <aside class="cabin__aside" aria-labelledby="facts-title">
          <h2 id="facts-title" class="subhead">{{ t.facts }}</h2>
          <FactsList :cabin="cabin" stacked />
          <p v-if="Number.isInteger(cabin.priceNight)" class="cabin__price">
            <strong>{{ formatNok(cabin.priceNight as number, lang) }}</strong> {{ t.perNight }}
          </p>
          <p class="muted">{{ t.minNights(minNightsOf(cabin)) }}</p>
          <p><a class="button" href="#booking">{{ t.form.title }}</a></p>
          <div v-if="cabin.geo" class="locator">
            <LocatorMap class="locator__map" :lat="cabin.geo.lat" :lng="cabin.geo.lng" :label="t.cabinPage.locatorMap(regionName?.text || location.text || name.text)" />
            <div>
              <h3 class="locator__title">{{ t.cabinPage.locator }}</h3>
              <p v-if="regionName" :lang="other(regionName.lang)">{{ regionName.text }}</p>
              <p v-if="location.text" class="muted" :lang="other(location.lang)">{{ location.text }}</p>
            </div>
          </div>
        </aside>
      </div>

      <BookingPanel :cabin="cabin" :lang="lang" />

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
