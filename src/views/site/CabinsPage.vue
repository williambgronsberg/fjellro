<script lang="ts">
/*
 * What the page remembers between visits within one session: the cabin list
 * (so Back can draw it at once) and, when you leave for a cabin, how many
 * cards were shown and how far down you were. Restored only when you come
 * back to the same history entry, so a fresh visit starts at the top.
 */
import type { CabinSummary } from "../../lib/data.ts";

let cachedCabins: CabinSummary[] | null = null;
interface LeftAt { fullPath: string; position: number; shown: number; y: number }
let leftAt = null as LeftAt | null;
const historyPosition = () => (typeof window === "undefined" ? -1 : Number(window.history.state?.position ?? -1));
</script>

<script setup lang="ts">
/* /hytter and /en/cabins: search and filters in the URL, the list, and the map of Norway beside it. */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import { usePageMeta } from "../../lib/seo.ts";
import { useLang } from "../../composables/useLang.ts";
import { loadCabins, useAsyncData } from "../../lib/data.ts";
import { routeName } from "../../lib/i18n.ts";
import {
  DATE_PARAMS, EMPTY_FILTERS, activeCount, applyFilters, buildIndex, isFiltered, parseQuery, toQuery, type Filters,
} from "../../lib/browse.ts";
import { dateState, formatStayRange, todayForStay, useStaySearch, type DateState } from "../../lib/availability-search.ts";
import BrowseBar from "../../components/BrowseBar.vue";
import CabinFilters from "../../components/CabinFilters.vue";
import CabinGrid from "../../components/CabinGrid.vue";
import CabinMap from "../../components/CabinMap.vue";
import FilterChips from "../../components/FilterChips.vue";
import LoadState from "../../components/LoadState.vue";

const STEP = 36;
const { lang, s, t } = useLang();
const route = useRoute();
const router = useRouter();
const asyncData = useAsyncData("cabins", loadCabins);
const { pending, error, reload } = asyncData;
// Fresh data wins; the cached list only fills the gap while it loads (Back from a cabin).
const data = computed(() => asyncData.data.value ?? cachedCabins);
watch(() => asyncData.data.value, (v) => { if (v) cachedCabins = v; }, { immediate: true });

// The prerendered HTML is the unfiltered list, so the URL's filters are read
// only once mounted; before that the first render matches the static HTML.
const mounted = ref(false);
const filters = computed<Filters>(() => (mounted.value ? parseQuery(route.query, lang.value) : EMPTY_FILTERS));
const active = computed(() => isFiltered(filters.value));

const index = computed(() => buildIndex(data.value || []));
/** Every filter except the dates. */
const matches = computed(() => (data.value ? applyFilters(data.value, filters.value, lang.value, index.value) : []));

// ----- dates -------------------------------------------------------------------------

const dates = computed<DateState>(() => (mounted.value ? dateState(filters.value.arrival, filters.value.departure, todayForStay()) : { kind: "none" }));
const stay = useStaySearch(dates, matches);
const searching = computed(() => dates.value.kind === "ok");
const checking = computed(() => searching.value && (stay.status.value === "loading" || stay.status.value === "idle"));
const stayFailed = computed(() => searching.value && stay.status.value === "error");

const results = computed(() => {
  if (!searching.value) return matches.value;
  if (stayFailed.value) return matches.value;
  const r = stay.result.value;
  return r ? matches.value.filter((c) => r.free.has(c.slug)) : [];
});
const stays = computed(() => {
  const r = stay.result.value;
  return r ? new Map([...r.free].map(([slug, quote]) => [slug, { quote }])) : null;
});

const dateMessage = computed(() => {
  const d = dates.value;
  const m = t.value.browse.dates;
  if (d.kind === "partial") return d.missing === "departure" ? m.pickDeparture : m.pickArrival;
  if (d.kind === "invalid") return d.reason === "past" ? m.past : d.reason === "order" ? m.order : m.tooLong(28);
  return "";
});
const range = computed(() => formatStayRange(filters.value.arrival, filters.value.departure, lang.value));

/** Dates and guests ride along to the cabin page (contract: ankomst/avreise/gjester, arrival/departure/guests). */
const linkQuery = computed<Record<string, string> | undefined>(() => {
  const p = DATE_PARAMS[lang.value];
  const out: Record<string, string> = {};
  if (dates.value.kind === "ok") {
    out[p.arrival] = filters.value.arrival;
    out[p.departure] = filters.value.departure;
  }
  if (filters.value.guests) out[p.guests] = String(filters.value.guests);
  return Object.keys(out).length ? out : undefined;
});

const countText = computed(() => {
  const b = t.value.browse;
  if (checking.value) return b.stay.checking;
  if (searching.value && !stayFailed.value) return results.value.length ? b.stay.free(results.value.length, "").trim() : b.stay.none(range.value);
  return b.countFor(results.value.length);
});

// ----- changing filters ------------------------------------------------------------------

/** Sort, selects, dates and search replace the history entry (Back leaves the page); category chips push. */
function change(patch: Partial<Filters>, replace = false) {
  const query = toQuery({ ...filters.value, ...patch }, lang.value);
  const to = { name: routeName("cabins", lang.value), query };
  void (replace ? router.replace(to) : router.push(to));
}
const reset = () => router.push({ name: routeName("cabins", lang.value), query: toQuery({ sort: filters.value.sort }, lang.value) });
const search = (q: string) => change({ q }, true);
const clearGuests = () => change({ guests: 0 }, true);
const clearDates = () => change({ arrival: "", departure: "" }, true);

// ----- paging, and keeping the place on Back --------------------------------------------------

const shown = ref(STEP);
const restoring = leftAt && leftAt.fullPath === route.fullPath && leftAt.position === historyPosition() ? leftAt : null;
if (restoring) shown.value = restoring.shown;
// A different search starts from the first page again.
watch(() => route.fullPath, () => (shown.value = STEP));

onBeforeRouteLeave((to) => {
  leftAt = to.meta.page === "cabin" ? { fullPath: route.fullPath, position: historyPosition(), shown: shown.value, y: window.scrollY } : null;
});

// ----- map and list ----------------------------------------------------------------------------

const view = ref<"list" | "map">("list");
const hovered = ref<string | null>(null);
const picked = ref<string | null>(null);
const layout = ref<HTMLElement | null>(null);
const filtersEl = ref<InstanceType<typeof CabinFilters> | null>(null);
let pickedTimer: ReturnType<typeof setTimeout> | undefined;
const smooth = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

async function setView(v: "list" | "map") {
  view.value = v;
  await nextTick();
  layout.value?.scrollIntoView({ block: "start", behavior: smooth() });
}

/** Show a cabin's card in the list: page far enough, scroll to it, mark it for a moment. */
async function focusCabin(slug: string, switchToList = false) {
  const at = results.value.findIndex((c) => c.slug === slug);
  if (at < 0) return;
  if (at >= shown.value) shown.value = Math.ceil((at + 1) / STEP) * STEP;
  if (switchToList) view.value = "list";
  await nextTick();
  document.querySelector(`.browse__list [data-slug="${CSS.escape(slug)}"]`)?.scrollIntoView({ block: "center", behavior: smooth() });
  picked.value = slug;
  clearTimeout(pickedTimer);
  pickedTimer = setTimeout(() => (picked.value = null), 2500);
}
// With the list beside the map, picking a dot goes straight to its card; on phones the card on the map has "Vis i listen".
function onSelect(slug: string) {
  if (window.matchMedia("(min-width: 64rem)").matches) void focusCabin(slug);
}

/** Restoring the place is a jump, not the page's smooth scrolling from the top. */
const jumpTo = (y: number) => window.scrollTo({ top: y, left: 0, behavior: "instant" });

onMounted(async () => {
  mounted.value = true;
  await nextTick();
  if (restoring) {
    jumpTo(restoring.y);
    // The list may still be arriving; try once more when it has.
    if (!data.value) {
      const stop = watch(data, async (v) => {
        if (!v) return;
        stop();
        await nextTick();
        jumpTo(restoring.y);
      });
    }
  }
});
onBeforeUnmount(() => clearTimeout(pickedTimer));

usePageMeta({
  title: () => `${s.value.cabinsTitle} – Fjellro`,
  description: () => s.value.cabinsLead,
});
</script>

<template>
  <section class="section page-intro browse">
    <div class="section__inner browse__inner">
      <header class="browse__head">
        <p class="eyebrow">{{ t.browse.eyebrow }}</p>
        <h1 class="page-title">{{ s.cabinsTitle }}</h1>
        <p class="page-lead">{{ s.cabinsLead }}</p>
      </header>

      <template v-if="data">
        <BrowseBar
          :q="filters.q"
          :count-text="countText"
          :active-filters="activeCount(filters)"
          :view="view"
          :busy="checking"
          @search="search"
          @open-filters="filtersEl?.open()"
          @view="setView"
        />
        <CabinFilters
          ref="filtersEl"
          :filters="filters"
          :count="results.length"
          :checking="checking"
          :date-message="dateMessage"
          @change="change"
          @reset="reset"
        />
        <FilterChips :filters="filters" @change="change($event, true)" @reset="reset" />

        <div v-if="stayFailed" class="browse__notice" role="alert">
          <p>{{ t.browse.stay.error }}</p>
          <button type="button" class="button button--small" @click="stay.retry">{{ t.browse.stay.retry }}</button>
        </div>
        <p v-else-if="searching && stay.result.value?.tooShort && results.length" class="browse__note">{{ t.browse.stay.tooShort(stay.result.value.tooShort) }}</p>

        <div ref="layout" :class="['browse__layout', `browse__layout--${view}`]">
          <div class="browse__list">
            <div v-if="checking" class="browse__checking" aria-hidden="true">
              <div v-for="n in 6" :key="n" class="skeleton browse__checking-card" />
            </div>
            <CabinGrid
              v-else-if="results.length"
              v-model:shown="shown"
              :cabins="results"
              :step="STEP"
              heading-level="h2"
              :active-slug="hovered"
              :picked-slug="picked"
              :stays="stays"
              :link-query="linkQuery"
              @hover="hovered = $event"
            />
            <div v-else-if="data.length" class="empty-state">
              <template v-if="searching">
                <h2 class="empty-state__title">{{ t.browse.stay.none(range) }}</h2>
                <p>{{ t.browse.stay.noneHelp }}</p>
                <div class="empty-state__actions">
                  <button type="button" class="button" @click="clearDates">{{ t.browse.stay.clearDates }}</button>
                  <button v-if="filters.guests" type="button" class="button button--ghost" @click="clearGuests">{{ t.browse.stay.clearGuests }}</button>
                  <button v-if="active" type="button" class="button button--ghost" @click="reset">{{ t.browse.filters.reset }}</button>
                </div>
              </template>
              <template v-else>
                <h2 class="empty-state__title">{{ t.browse.empty.title }}</h2>
                <p>{{ t.browse.empty.text }}</p>
                <button type="button" class="button" @click="reset">{{ t.browse.filters.reset }}</button>
              </template>
            </div>
            <p v-else class="empty">{{ t.noCabins }}</p>
          </div>
          <div class="browse__map">
            <CabinMap :cabins="results" :active-slug="hovered" :link-query="linkQuery" @hover="hovered = $event" @select="onSelect" @show-in-list="focusCabin($event, true)" />
          </div>
        </div>
      </template>
      <LoadState v-else :pending="pending" :error="error" @retry="reload" />
    </div>
  </section>
</template>
