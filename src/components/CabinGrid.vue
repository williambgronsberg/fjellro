<script setup lang="ts">
/* A list of cabin cards, showing the first `step` and then more on request (no infinite scroll). */
import { computed, ref } from "vue";
import { useLang } from "../composables/useLang.ts";
import type { CabinSummary } from "../lib/data.ts";
import CabinCard, { type CardStay } from "./CabinCard.vue";

const props = withDefaults(
  defineProps<{
    cabins: CabinSummary[];
    headingLevel?: "h2" | "h3";
    step?: number;
    paged?: boolean;
    /** Controlled paging: how many cards are shown. The page keeps it so it survives leaving and coming back. */
    shown?: number;
    stays?: Map<string, CardStay> | null;
    linkQuery?: Record<string, string>;
  }>(),
  { step: 12, paged: true, headingLevel: "h3", shown: undefined, stays: null, linkQuery: undefined },
);
const emit = defineEmits<{ "update:shown": [n: number] }>();
const { t } = useLang();
const own = ref(props.step);
const count = computed(() => props.shown ?? own.value);
const visible = computed(() => (props.paged ? props.cabins.slice(0, count.value) : props.cabins));
const left = computed(() => props.cabins.length - visible.value.length);
function more() {
  const n = count.value + props.step;
  own.value = n;
  emit("update:shown", n);
}
</script>

<template>
  <div class="cabin-list">
    <ul class="cabin-grid">
      <CabinCard
        v-for="cabin in visible"
        :key="cabin.slug"
        :cabin="cabin"
        :heading-level="headingLevel"
        :stay="stays?.get(cabin.slug) ?? null"
        :link-query="linkQuery"
      />
    </ul>
    <div v-if="left > 0" class="cabin-list__more">
      <p class="muted">{{ t.browse.showing(visible.length, cabins.length) }}</p>
      <button type="button" class="button button--ghost" @click="more">{{ t.browse.showMore(left) }}</button>
    </div>
  </div>
</template>
