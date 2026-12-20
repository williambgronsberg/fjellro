<script setup lang="ts">
/* A small Norway with one point: where a cabin is. */
import { computed } from "vue";
import { NORWAY_WIDTH, project } from "../lib/norway-map.ts";
import NorwayMap from "./NorwayMap.vue";

const props = defineProps<{ lat: number; lng: number; label: string }>();
const pos = computed(() => project(props.lat, props.lng));
const r = NORWAY_WIDTH / 100;
</script>

<template>
  <NorwayMap :label="label">
    <circle class="locator-halo" :cx="pos.x" :cy="pos.y" :r="r * 11" />
    <circle class="locator-dot" :cx="pos.x" :cy="pos.y" :r="r * 4.2" />
  </NorwayMap>
</template>
