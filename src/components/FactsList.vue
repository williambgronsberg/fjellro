<script setup lang="ts">
/* Sleeps, bedrooms, bathrooms and area. Zero bedrooms/bathrooms are left out; the stacked variant gets small icons. */
import { computed } from "vue";
import { useLang } from "../composables/useLang.ts";
import type { Cabin } from "../lib/types.ts";

const props = defineProps<{ cabin: Pick<Cabin, "sleeps" | "bedrooms" | "bathrooms" | "areaM2">; stacked?: boolean; compact?: boolean }>();
const { t } = useLang();
const positive = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;

// One 24x24 path per fact (inline, stroke only, so it follows the text colour).
const PATHS = {
  sleeps: "M8 11a3 3 0 100-6 3 3 0 000 6zM2.5 19a5.5 5.5 0 0111 0M16 11a2.5 2.5 0 100-5M17.5 14.2A5 5 0 0121.5 19",
  bedrooms: "M3 18V7M3 14h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7 11.5a1.5 1.5 0 100-.01",
  bathrooms: "M4 12h16v2a5 5 0 01-5 5H9a5 5 0 01-5-5v-2zM7 12V6a2 2 0 013.5-1.3M6 19l-1 2M18 19l1 2",
  area: "M4 4h16v16H4zM4 9h5M9 4v5",
} as const;

const items = computed(() => {
  const c = props.cabin;
  return [
    c.sleeps ? { key: "sleeps", text: t.value.sleeps(c.sleeps) } : null,
    positive(c.bedrooms) ? { key: "bedrooms", text: t.value.bedrooms(c.bedrooms) } : null,
    !props.compact && positive(c.bathrooms) ? { key: "bathrooms", text: t.value.bathrooms(c.bathrooms) } : null,
    c.areaM2 ? { key: "area", text: t.value.area(c.areaM2) } : null,
  ].filter((x): x is { key: keyof typeof PATHS; text: string } => !!x);
});
</script>

<template>
  <ul v-if="items.length" :class="['facts', { 'facts--stacked': stacked }]">
    <li v-for="item in items" :key="item.key">
      <svg v-if="stacked" class="facts__icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path :d="PATHS[item.key]" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
      {{ item.text }}
    </li>
  </ul>
</template>
