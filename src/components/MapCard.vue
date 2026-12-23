<script setup lang="ts">
/* The card shown on the cabin map when a dot is chosen: one cabin, or a list when several sit on the same spot. */
import { computed } from "vue";
import { useLang } from "../composables/useLang.ts";
import { useCover } from "../composables/useCover.ts";
import { categoryOf, regionOf } from "../lib/catalog.ts";
import { formatNok } from "../lib/core.ts";
import { photoSrc, type CabinSummary } from "../lib/data.ts";
import { pick, routeName } from "../lib/i18n.ts";

const props = defineProps<{ cabins: CabinSummary[]; linkQuery?: Record<string, string> }>();
defineEmits<{ close: []; "show-in-list": [slug: string] }>();
const { lang, t } = useLang();
const cabin = computed(() => props.cabins[0]);
const { bind, cover } = useCover(() => cabin.value.slug);
const name = computed(() => pick(cabin.value.name, lang.value));
const region = computed(() => regionOf(cabin.value.region));
const category = computed(() => categoryOf(cabin.value.category));
const link = (slug: string) => ({ name: routeName("cabin", lang.value), params: { slug }, query: props.linkQuery });
const price = (c: CabinSummary) => (Number.isInteger(c.priceNight) ? t.value.priceFrom(formatNok(c.priceNight as number, lang.value)) : "");
</script>

<template>
  <div v-if="cabins.length > 1" class="map-card__inner map-card__inner--group">
    <p class="map-card__eyebrow">{{ t.browse.map.group(cabins.length) }}</p>
    <ul class="map-card__list">
      <li v-for="c in cabins" :key="c.slug">
        <RouterLink :to="link(c.slug)">
          <span class="map-card__list-name">{{ pick(c.name, lang).text }}</span>
          <span class="map-card__list-price">{{ price(c) }}</span>
        </RouterLink>
      </li>
    </ul>
    <button type="button" class="map-card__close" :aria-label="t.browse.map.close" @click="$emit('close')">×</button>
  </div>
  <div v-else class="map-card__inner">
    <div :ref="bind" class="map-card__media">
      <img v-if="cover" :src="photoSrc(cover.mime, cover.thumb)" alt="" :width="cover.width" :height="cover.height">
      <div v-else-if="cover === undefined" class="skeleton" aria-hidden="true" />
    </div>
    <div class="map-card__text">
      <p class="map-card__eyebrow">
        {{ category ? pick(category.name, lang).text : "" }}<template v-if="region"> · {{ pick(region.name, lang).text }}</template>
      </p>
      <p class="map-card__title">{{ name.text }}</p>
      <p v-if="price(cabin)" class="map-card__price">{{ price(cabin) }}</p>
      <div class="map-card__actions">
        <RouterLink class="map-card__link" :to="link(cabin.slug)">{{ t.browse.map.open }}</RouterLink>
        <button type="button" class="map-card__list-btn" @click="$emit('show-in-list', cabin.slug)">{{ t.browse.map.showInList }}</button>
      </div>
    </div>
    <button type="button" class="map-card__close" :aria-label="t.browse.map.close" @click="$emit('close')">×</button>
  </div>
</template>
