<script setup lang="ts">
/*
 * One dot per cabin. Keyboard: the dots form one tab stop; arrow keys move
 * to the nearest dot in that direction, Enter/Space opens the cabin card,
 * Escape closes it. The card is docked at the bottom of the map.
 */
import { computed, nextTick, ref, watch } from "vue";
import { useLang } from "../composables/useLang.ts";
import { regionOf } from "../lib/catalog.ts";
import { formatNok } from "../lib/core.ts";
import type { CabinSummary } from "../lib/data.ts";
import { pick } from "../lib/i18n.ts";
import { NORWAY_WIDTH, project } from "../lib/norway-map.ts";
import MapCard from "./MapCard.vue";
import NorwayMap from "./NorwayMap.vue";

const props = defineProps<{ cabins: CabinSummary[]; activeSlug: string | null }>();
const emit = defineEmits<{ hover: [slug: string | null] }>();
const { lang, t } = useLang();

interface Dot { cabin: CabinSummary; x: number; y: number; label: string }
const dots = computed<Dot[]>(() => {
  const out: Dot[] = [];
  for (const cabin of props.cabins) {
    if (!cabin.geo) continue;
    const { x, y } = project(cabin.geo.lat, cabin.geo.lng);
    const region = regionOf(cabin.region);
    const price = Number.isInteger(cabin.priceNight) ? t.value.priceFrom(formatNok(cabin.priceNight as number, lang.value)) : "";
    out.push({ cabin, x, y, label: t.value.browse.map.dot(pick(cabin.name, lang.value).text, region ? pick(region.name, lang.value).text : "", price) });
  }
  return out;
});
const withoutGeo = computed(() => props.cabins.length - dots.value.length);

const r = NORWAY_WIDTH / 100;
const selected = ref<string | null>(null);
const tabStop = ref<string | null>(null);
const root = ref<HTMLElement | null>(null);
const selectedDot = computed(() => dots.value.find((d) => d.cabin.slug === selected.value));
const activeDot = computed(() => dots.value.find((d) => d.cabin.slug === props.activeSlug) || selectedDot.value);
const stop = computed(() => (dots.value.some((d) => d.cabin.slug === tabStop.value) ? tabStop.value : dots.value[0]?.cabin.slug));

watch(dots, (list) => {
  if (selected.value && !list.some((d) => d.cabin.slug === selected.value)) selected.value = null;
});

const focusDot = (slug: string) => root.value?.querySelector<SVGGElement>(`[data-dot="${slug}"]`)?.focus();

function move(from: Dot, key: string) {
  const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key];
  if (!dir) return;
  let best: Dot | null = null;
  let bestScore = Infinity;
  for (const d of dots.value) {
    if (d === from) continue;
    const dx = d.x - from.x;
    const dy = d.y - from.y;
    const along = dx * dir[0] + dy * dir[1];
    if (along <= 0) continue;
    const across = Math.abs(dx * dir[1] - dy * dir[0]);
    const score = along + across * 2;
    if (score < bestScore) { bestScore = score; best = d; }
  }
  if (best) focusDot(best.cabin.slug);
}

function onKey(e: KeyboardEvent, d: Dot) {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    selected.value = d.cabin.slug;
  } else if (e.key === "Escape" && selected.value) {
    selected.value = null;
  } else if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    move(d, e.key);
  }
}

async function close() {
  const slug = selected.value;
  selected.value = null;
  await nextTick();
  if (slug) focusDot(slug);
}
</script>

<template>
  <div ref="root" class="cabin-map">
    <NorwayMap :label="t.browse.map.label">
      <g class="map-dots">
        <g
          v-for="d in dots"
          :key="d.cabin.slug"
          :data-dot="d.cabin.slug"
          :class="['map-dot', `cat--${d.cabin.category || 'none'}`, { 'is-selected': d.cabin.slug === selected }]"
          role="button"
          :tabindex="d.cabin.slug === stop ? 0 : -1"
          :aria-label="d.label"
          :aria-pressed="d.cabin.slug === selected ? 'true' : 'false'"
          @click="selected = d.cabin.slug"
          @keydown="onKey($event, d)"
          @focus="tabStop = d.cabin.slug; emit('hover', d.cabin.slug)"
          @blur="emit('hover', null)"
          @mouseenter="emit('hover', d.cabin.slug)"
          @mouseleave="emit('hover', null)"
        >
          <circle class="map-dot__hit" :cx="d.x" :cy="d.y" :r="r * 2.4" />
          <circle class="map-dot__dot" :cx="d.x" :cy="d.y" :r="r * 1.0" />
        </g>
      </g>
      <g v-if="activeDot" class="map-ring" aria-hidden="true">
        <circle :cx="activeDot.x" :cy="activeDot.y" :r="r * 2.5" />
        <circle class="map-ring__core" :cx="activeDot.x" :cy="activeDot.y" :r="r * 1.3" />
      </g>
    </NorwayMap>
    <p class="cabin-map__hint">{{ t.browse.map.hint }}</p>
    <p v-if="withoutGeo" class="cabin-map__hint">{{ t.browse.map.noGeo(withoutGeo) }}</p>

    <div v-if="selectedDot" class="map-card" role="region" :aria-label="t.browse.map.card" @keydown.esc="close">
      <MapCard :key="selectedDot.cabin.slug" :cabin="selectedDot.cabin" @close="close" />
    </div>
  </div>
</template>
