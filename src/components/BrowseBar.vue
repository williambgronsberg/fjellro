<script setup lang="ts">
/*
 * The bar above the list: search, the result count (a live region), and on
 * narrow screens the "Filtrer (n)" button. It sticks to the top of the
 * screen on phones, so the count and filters stay in reach while scrolling.
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useLang } from "../composables/useLang.ts";

const props = defineProps<{ q: string; countText: string; activeFilters: number; busy: boolean }>();
const emit = defineEmits<{ search: [q: string]; "open-filters": [] }>();
const { t } = useLang();
const f = computed(() => t.value.browse.filters);

const q = ref(props.q);
watch(() => props.q, (v) => { if (v !== q.value.trim()) q.value = v; });
let timer: ReturnType<typeof setTimeout> | undefined;
function onSearch() {
  clearTimeout(timer);
  timer = setTimeout(() => emit("search", q.value), 250);
}
function submit() {
  clearTimeout(timer);
  emit("search", q.value);
}
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="browse-bar">
    <div class="browse-bar__row">
      <form class="browse-bar__search field" role="search" :aria-label="f.search" @submit.prevent="submit">
        <label for="f-q" class="visually-hidden">{{ f.search }}</label>
        <input id="f-q" v-model="q" type="search" :placeholder="f.searchPlaceholder" autocomplete="off" enterkeyhint="search" @input="onSearch">
      </form>
      <button type="button" class="button button--ghost browse-bar__filter" aria-haspopup="dialog" @click="emit('open-filters')">{{ f.open(activeFilters) }}</button>
    </div>
    <div class="browse-bar__row browse-bar__row--meta">
      <p class="browse-bar__count" role="status" aria-live="polite" aria-atomic="true" :aria-busy="busy">{{ countText }}</p>
    </div>
  </div>
</template>
