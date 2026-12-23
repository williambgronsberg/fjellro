<script setup lang="ts">
/*
 * Filter controls. Pure: gets the current filters, emits changes; the page puts them in the URL.
 * Wide screens (64rem+) show it inline. Narrower screens show it as a sheet
 * (a modal <dialog>: focus stays inside, Esc and the close button close it)
 * opened from the "Filtrer (n)" button in the bar.
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useLang } from "../composables/useLang.ts";
import { CATEGORIES, REGIONS } from "../lib/catalog.ts";
import { formatNok } from "../lib/core.ts";
import { BEDROOM_STEPS, GUEST_STEPS, PRICE_STEPS, SORT_KEYS, type Filters } from "../lib/browse.ts";
import { isoFromDay } from "../lib/core.ts";
import { todayForStay } from "../lib/availability-search.ts";
import { pick } from "../lib/i18n.ts";

const props = defineProps<{ filters: Filters; count: number; checking: boolean; dateMessage: string }>();
const emit = defineEmits<{ change: [patch: Partial<Filters>, replace?: boolean]; reset: [] }>();
const { lang, t } = useLang();
const f = computed(() => t.value.browse.filters);

const dlg = ref<HTMLDialogElement | null>(null);
const modal = ref(false);
let wide: MediaQueryList | undefined;

/** Wide: the form sits in the page (dialog shown without a backdrop). Narrow: closed until opened as a sheet. */
function sync() {
  const d = dlg.value;
  if (!d || !wide) return;
  if (wide.matches) {
    if (d.matches(":modal")) d.close();
    if (!d.open) d.show();
    modal.value = false;
  } else if (d.open && !d.matches(":modal")) d.close();
}
onMounted(() => {
  wide = window.matchMedia("(min-width: 64rem)");
  wide.addEventListener("change", sync);
  sync();
  // The minimum date depends on today, so it is set after mount (not in the prerendered HTML).
  today.value = isoFromDay(todayForStay());
});
onBeforeUnmount(() => wide?.removeEventListener("change", sync));

function open() {
  const d = dlg.value;
  if (!d || d.matches(":modal")) return;
  if (d.open) d.close();
  d.showModal();
  modal.value = true;
}
function close() {
  if (dlg.value?.matches(":modal")) dlg.value.close();
}
defineExpose({ open });

const today = ref("");
const minDeparture = computed(() => {
  const a = props.filters.arrival;
  if (!a) return today.value;
  const d = new Date(`${a}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
});
function onArrival(e: Event) {
  const arrival = (e.target as HTMLInputElement).value;
  // A departure on or before the new arrival no longer makes sense.
  const departure = props.filters.departure && arrival && props.filters.departure <= arrival ? "" : props.filters.departure;
  emit("change", { arrival, departure }, true);
}
const onDeparture = (e: Event) => emit("change", { departure: (e.target as HTMLInputElement).value }, true);

const withCurrent = (steps: number[], v: number) => (v && !steps.includes(v) ? [...steps, v].sort((a, b) => a - b) : steps);
const guestSteps = computed(() => withCurrent(GUEST_STEPS, props.filters.guests));
const priceSteps = computed(() => withCurrent(PRICE_STEPS, props.filters.maxPrice));
const bedroomSteps = computed(() => withCurrent(BEDROOM_STEPS, props.filters.bedrooms));
const num = (e: Event) => Number((e.target as HTMLSelectElement).value) || 0;
</script>

<template>
  <dialog
    ref="dlg"
    class="filters-dialog"
    open
    :aria-label="f.title"
    @close="modal = false"
    @click.self="close"
  >
    <div class="filters-sheet">
      <header class="filters-sheet__head">
        <h2 class="filters-sheet__title">{{ f.title }}</h2>
        <button type="button" class="filters-sheet__close" :aria-label="f.close" @click="close">×</button>
      </header>

      <form class="filters" :aria-label="f.label" @submit.prevent="close">
        <fieldset class="filters__dates">
          <legend>{{ f.dates }}</legend>
          <div class="field">
            <label for="f-arrival">{{ f.arrival }}</label>
            <input id="f-arrival" type="date" :value="filters.arrival" :min="today || undefined" @change="onArrival">
          </div>
          <div class="field">
            <label for="f-departure">{{ f.departure }}</label>
            <input id="f-departure" type="date" :value="filters.departure" :min="minDeparture || undefined" @change="onDeparture">
          </div>
          <p v-if="dateMessage" class="filters__note" role="status">{{ dateMessage }}</p>
        </fieldset>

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
            <select id="f-region" :value="filters.region" @change="emit('change', { region: ($event.target as HTMLSelectElement).value as never }, true)">
              <option value="">{{ f.allRegions }}</option>
              <option v-for="r in REGIONS" :key="r.key" :value="r.key">{{ pick(r.name, lang).text }}</option>
            </select>
          </div>
          <div class="field">
            <label for="f-guests">{{ f.guests }}</label>
            <select id="f-guests" :value="filters.guests" @change="emit('change', { guests: num($event) }, true)">
              <option :value="0">{{ f.anyGuests }}</option>
              <option v-for="n in guestSteps" :key="n" :value="n">{{ f.guestsOption(n) }}</option>
            </select>
          </div>
          <div class="field">
            <label for="f-bedrooms">{{ f.bedrooms }}</label>
            <select id="f-bedrooms" :value="filters.bedrooms" @change="emit('change', { bedrooms: num($event) }, true)">
              <option :value="0">{{ f.anyBedrooms }}</option>
              <option v-for="n in bedroomSteps" :key="n" :value="n">{{ f.bedroomsOption(n) }}</option>
            </select>
          </div>
          <div class="field">
            <label for="f-max">{{ f.maxPrice }}</label>
            <select id="f-max" :value="filters.maxPrice" @change="emit('change', { maxPrice: num($event) }, true)">
              <option :value="0">{{ f.anyPrice }}</option>
              <option v-for="p in priceSteps" :key="p" :value="p">{{ f.priceOption(formatNok(p, lang)) }}</option>
            </select>
          </div>
          <div class="field">
            <label for="f-sort">{{ f.sort }}</label>
            <select id="f-sort" :value="filters.sort" @change="emit('change', { sort: ($event.target as HTMLSelectElement).value as never }, true)">
              <option v-for="k in SORT_KEYS" :key="k" :value="k">{{ f.sorts[k] }}</option>
            </select>
          </div>
        </div>
      </form>

      <footer class="filters-sheet__foot">
        <button type="button" class="link-button" @click="emit('reset')">{{ f.reset }}</button>
        <button type="button" class="button" @click="close">{{ checking ? t.browse.stay.checking : f.apply(count) }}</button>
      </footer>
    </div>
  </dialog>
</template>
