<script setup lang="ts">
/* Filter controls. Pure: gets the current filters, emits changes; the page puts them in the URL. */
import { computed, ref, watch } from "vue";
import { useLang } from "../composables/useLang.ts";
import { CATEGORIES, REGIONS } from "../lib/catalog.ts";
import { formatNok } from "../lib/core.ts";
import { GUEST_STEPS, PRICE_STEPS, SORT_KEYS, type Filters } from "../lib/browse.ts";
import { pick } from "../lib/i18n.ts";

const props = defineProps<{ filters: Filters; count: number; active: boolean }>();
const emit = defineEmits<{ change: [patch: Partial<Filters>, replace?: boolean]; reset: [] }>();
const { lang, t } = useLang();
const f = computed(() => t.value.browse.filters);

const q = ref(props.filters.q);
watch(() => props.filters.q, (v) => { if (v !== q.value.trim()) q.value = v; });
let timer: ReturnType<typeof setTimeout> | undefined;
function onSearch() {
  clearTimeout(timer);
  timer = setTimeout(() => emit("change", { q: q.value }, true), 250);
}

const guestSteps = computed(() => (props.filters.guests && !GUEST_STEPS.includes(props.filters.guests) ? [...GUEST_STEPS, props.filters.guests].sort((a, b) => a - b) : GUEST_STEPS));
const priceSteps = computed(() => (props.filters.maxPrice && !PRICE_STEPS.includes(props.filters.maxPrice) ? [...PRICE_STEPS, props.filters.maxPrice].sort((a, b) => a - b) : PRICE_STEPS));
const sortLabel = { name: "name", price: "price", priceDesc: "priceDesc", size: "size" } as const;
const num = (e: Event) => Number((e.target as HTMLSelectElement).value) || 0;
</script>

<template>
  <form class="filters" role="search" :aria-label="f.label" @submit.prevent="emit('change', { q }, true)">
    <div class="filters__search field">
      <label for="f-q">{{ f.search }}</label>
      <input id="f-q" v-model="q" type="search" :placeholder="f.searchPlaceholder" autocomplete="off" enterkeyhint="search" @input="onSearch">
    </div>

    <div class="filters__cats" role="group" :aria-label="f.category">
      <button type="button" class="chip" :aria-pressed="!filters.category" @click="emit('change', { category: '' })">{{ f.allCategories }}</button>
      <button
        v-for="c in CATEGORIES"
        :key="c.key"
        type="button"
        :class="['chip', `cat--${c.key}`]"
        :aria-pressed="filters.category === c.key"
        @click="emit('change', { category: filters.category === c.key ? '' : c.key })"
      >
        <i class="swatch" aria-hidden="true" />{{ pick(c.name, lang).text }}
      </button>
    </div>

    <div class="filters__selects">
      <div class="field">
        <label for="f-region">{{ f.region }}</label>
        <select id="f-region" :value="filters.region" @change="emit('change', { region: ($event.target as HTMLSelectElement).value as never })">
          <option value="">{{ f.allRegions }}</option>
          <option v-for="r in REGIONS" :key="r.key" :value="r.key">{{ pick(r.name, lang).text }}</option>
        </select>
      </div>
      <div class="field">
        <label for="f-guests">{{ f.guests }}</label>
        <select id="f-guests" :value="filters.guests" @change="emit('change', { guests: num($event) })">
          <option :value="0">{{ f.anyGuests }}</option>
          <option v-for="n in guestSteps" :key="n" :value="n">{{ f.guestsOption(n) }}</option>
        </select>
      </div>
      <div class="field">
        <label for="f-max">{{ f.maxPrice }}</label>
        <select id="f-max" :value="filters.maxPrice" @change="emit('change', { maxPrice: num($event) })">
          <option :value="0">{{ f.anyPrice }}</option>
          <option v-for="p in priceSteps" :key="p" :value="p">{{ f.priceOption(formatNok(p, lang)) }}</option>
        </select>
      </div>
      <div class="field">
        <label for="f-sort">{{ f.sort }}</label>
        <select id="f-sort" :value="filters.sort" @change="emit('change', { sort: ($event.target as HTMLSelectElement).value as never })">
          <option v-for="k in SORT_KEYS" :key="k" :value="k">{{ f.sorts[sortLabel[k]] }}</option>
        </select>
      </div>
    </div>

    <div class="filters__status">
      <p class="filters__count" role="status" aria-live="polite" aria-atomic="true">{{ t.browse.count(count) }}</p>
      <button v-if="active" type="button" class="link-button" @click="emit('reset')">{{ f.reset }}</button>
    </div>
  </form>
</template>
