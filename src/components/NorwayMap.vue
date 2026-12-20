<script setup lang="ts">
/* The outline of Norway as inline SVG; marks go in the slot, in viewBox units. */
import { NEIGHBOURS_PATH, NORWAY_PATH, NORWAY_VIEWBOX, NORWAY_WIDTH } from "../lib/norway-map.ts";

defineProps<{ label?: string; decorative?: boolean }>();
/** 1% of the map's width: sizes for dots and text are given in these. */
const unit = NORWAY_WIDTH / 100;
</script>

<template>
  <svg
    class="norway-map"
    :viewBox="NORWAY_VIEWBOX"
    :role="decorative ? undefined : 'group'"
    :aria-label="decorative ? undefined : label"
    :aria-hidden="decorative ? 'true' : undefined"
    focusable="false"
  >
    <path v-if="NEIGHBOURS_PATH" class="norway-map__neighbours" :d="NEIGHBOURS_PATH" />
    <path class="norway-map__land" :d="NORWAY_PATH" />
    <slot :unit="unit" />
  </svg>
</template>
