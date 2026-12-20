<script setup lang="ts">
import { computed } from "vue";
import { useLang } from "../composables/useLang.ts";
import type { Cabin } from "../lib/types.ts";

const props = defineProps<{ cabin: Pick<Cabin, "sleeps" | "bedrooms" | "bathrooms" | "areaM2">; stacked?: boolean; compact?: boolean }>();
const { t } = useLang();
const items = computed(() => {
  const c = props.cabin;
  return [
    c.sleeps ? t.value.sleeps(c.sleeps) : "",
    Number.isInteger(c.bedrooms) ? t.value.bedrooms(c.bedrooms as number) : "",
    !props.compact && Number.isInteger(c.bathrooms) ? t.value.bathrooms(c.bathrooms as number) : "",
    c.areaM2 ? t.value.area(c.areaM2) : "",
  ].filter(Boolean);
});
</script>

<template>
  <ul v-if="items.length" :class="['facts', { 'facts--stacked': stacked }]">
    <li v-for="item in items" :key="item">{{ item }}</li>
  </ul>
</template>
