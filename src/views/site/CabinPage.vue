<script setup lang="ts">
/* One cabin: photos, description, facts, the owner's terms, calendar and booking. */
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { formatNok, minNightsOf } from "../../lib/core.ts";
import { lines, loadCabin, useAsyncData } from "../../lib/data.ts";
import { pick, routeName } from "../../lib/i18n.ts";
import BookingPanel from "../../components/BookingPanel.vue";
import CabinGallery from "../../components/CabinGallery.vue";
import FactsList from "../../components/FactsList.vue";
import LoadState from "../../components/LoadState.vue";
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
        </aside>
      </div>

      <BookingPanel :cabin="cabin" :lang="lang" />
    </template>

    <template v-else-if="loaded">
      <h1 class="page-title">Fjellro</h1>
      <p class="page-lead">{{ t.cabinNotFound }}</p>
      <p><RouterLink class="button" :to="{ name: routeName('cabins', lang) }">{{ t.allCabins }}</RouterLink></p>
    </template>

    <LoadState v-else :pending="pending" :error="error" @retry="reload" />
  </div>
</template>
