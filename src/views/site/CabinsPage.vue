<script setup lang="ts">
/* /hytter and /en/cabins: filters in the URL, the list, and the map of Norway beside it. */
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { loadCabins, useAsyncData } from "../../lib/data.ts";
import { routeName } from "../../lib/i18n.ts";
import { applyFilters, buildIndex, EMPTY_FILTERS, isFiltered, parseQuery, toQuery, type Filters } from "../../lib/browse.ts";
import CabinFilters from "../../components/CabinFilters.vue";
import CabinGrid from "../../components/CabinGrid.vue";
import CabinMap from "../../components/CabinMap.vue";
import LoadState from "../../components/LoadState.vue";

const { lang, s, t } = useLang();
const route = useRoute();
const router = useRouter();
const { data, pending, error, reload } = useAsyncData("cabins", loadCabins);

// The prerendered HTML is the unfiltered list, so the URL's filters are read
// only once mounted; before that the first render matches the static HTML.
const mounted = ref(false);
onMounted(() => (mounted.value = true));
const filters = computed<Filters>(() => (mounted.value ? parseQuery(route.query, lang.value) : EMPTY_FILTERS));
const active = computed(() => isFiltered(filters.value));

const index = computed(() => buildIndex(data.value || []));
const results = computed(() => (data.value ? applyFilters(data.value, filters.value, lang.value, index.value) : []));

function change(patch: Partial<Filters>, replace = false) {
  const query = toQuery({ ...filters.value, ...patch }, lang.value);
  const go = replace ? router.replace : router.push;
  go.call(router, { name: routeName("cabins", lang.value), query });
}
const reset = () => router.push({ name: routeName("cabins", lang.value), query: toQuery({ sort: filters.value.sort }, lang.value) });

const view = ref<"list" | "map">("list");
const hovered = ref<string | null>(null);

useHead({
  title: () => `${s.value.cabinsTitle} – Fjellro`,
  meta: [{ name: "description", content: () => s.value.cabinsLead }],
});
</script>

<template>
  <section class="section page-intro browse">
    <div class="section__inner">
      <header class="browse__head">
        <p class="eyebrow">{{ t.browse.eyebrow }}</p>
        <h1 class="page-title">{{ s.cabinsTitle }}</h1>
        <p class="page-lead">{{ s.cabinsLead }}</p>
      </header>

      <template v-if="data">
        <CabinFilters :filters="filters" :count="results.length" :active="active" @change="change" @reset="reset" />

        <div class="view-toggle" role="group" :aria-label="t.browse.view.label">
          <button type="button" :aria-pressed="view === 'list'" @click="view = 'list'">{{ t.browse.view.list }}</button>
          <button type="button" :aria-pressed="view === 'map'" @click="view = 'map'">{{ t.browse.view.map }}</button>
        </div>

        <div :class="['browse__layout', `browse__layout--${view}`]">
          <div class="browse__list">
            <CabinGrid v-if="results.length" :cabins="results" heading-level="h2" :active-slug="hovered" @hover="hovered = $event" />
            <div v-else-if="data.length" class="empty-state">
              <h2 class="empty-state__title">{{ t.browse.empty.title }}</h2>
              <p>{{ t.browse.empty.text }}</p>
              <button type="button" class="button" @click="reset">{{ t.browse.filters.reset }}</button>
            </div>
            <p v-else class="empty">{{ t.noCabins }}</p>
          </div>
          <div class="browse__map">
            <CabinMap :cabins="results" :active-slug="hovered" @hover="hovered = $event" />
          </div>
        </div>
      </template>
      <LoadState v-else :pending="pending" :error="error" @retry="reload" />
    </div>
  </section>
</template>
