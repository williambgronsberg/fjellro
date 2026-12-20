<script setup lang="ts">
import { computed } from "vue";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { CATEGORIES } from "../../lib/catalog.ts";
import { countBy, featured, representatives } from "../../lib/browse.ts";
import { DEFAULT_PAGES, loadCabins, loadPage, useAsyncData } from "../../lib/data.ts";
import { pick, routeName } from "../../lib/i18n.ts";
import CabinGrid from "../../components/CabinGrid.vue";
import CategoryTile from "../../components/CategoryTile.vue";
import HeroScene from "../../components/HeroScene.vue";
import LoadState from "../../components/LoadState.vue";
import ProseText from "../../components/ProseText.vue";
import RegionMap from "../../components/RegionMap.vue";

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

useHead({
  title: () => s.value.siteTitle,
  meta: [{ name: "description", content: () => s.value.siteDescription }],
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

  <section id="hytter" class="section section--dark on-dark" aria-labelledby="hytter-title">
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
</template>
