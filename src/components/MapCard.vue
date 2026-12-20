<script setup lang="ts">
/* The card docked on the cabin map when a dot is chosen. */
import { computed } from "vue";
import { useLang } from "../composables/useLang.ts";
import { useCover } from "../composables/useCover.ts";
import { categoryOf, regionOf } from "../lib/catalog.ts";
import { formatNok } from "../lib/core.ts";
import { photoSrc, type CabinSummary } from "../lib/data.ts";
import { pick, routeName } from "../lib/i18n.ts";

const props = defineProps<{ cabin: CabinSummary }>();
defineEmits<{ close: [] }>();
const { lang, t } = useLang();
const { bind, cover } = useCover(() => props.cabin.slug);
const name = computed(() => pick(props.cabin.name, lang.value));
const region = computed(() => regionOf(props.cabin.region));
const category = computed(() => categoryOf(props.cabin.category));
</script>

<template>
  <div class="map-card__inner">
    <div :ref="bind" class="map-card__media">
      <img v-if="cover" :src="photoSrc(cover.mime, cover.thumb)" alt="" :width="cover.width" :height="cover.height">
      <div v-else-if="cover === undefined" class="skeleton" aria-hidden="true" />
    </div>
    <div class="map-card__text">
      <p class="map-card__eyebrow">
        {{ category ? pick(category.name, lang).text : "" }}<template v-if="region"> · {{ pick(region.name, lang).text }}</template>
      </p>
      <p class="map-card__title">{{ name.text }}</p>
      <p v-if="Number.isInteger(cabin.priceNight)" class="map-card__price">{{ t.priceFrom(formatNok(cabin.priceNight as number, lang)) }}</p>
      <RouterLink class="map-card__link" :to="{ name: routeName('cabin', lang), params: { slug: cabin.slug } }">{{ t.browse.map.open }}</RouterLink>
    </div>
    <button type="button" class="map-card__close" :aria-label="t.browse.map.close" @click="$emit('close')">×</button>
  </div>
</template>
