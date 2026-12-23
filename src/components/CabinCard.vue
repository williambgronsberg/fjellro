<script setup lang="ts">
import { computed } from "vue";
import { useLang } from "../composables/useLang.ts";
import { useCover } from "../composables/useCover.ts";
import { categoryOf, regionOf } from "../lib/catalog.ts";
import { formatNok, type Quote } from "../lib/core.ts";
import { photoSrc, type CabinSummary } from "../lib/data.ts";
import { pick, routeName } from "../lib/i18n.ts";

/** What the search knows about this cabin for the chosen dates (price of the whole stay). */
export interface CardStay { quote: Quote | null }

const props = defineProps<{ cabin: CabinSummary; headingLevel?: "h2" | "h3"; active?: boolean; stay?: CardStay | null; linkQuery?: Record<string, string> }>();
const emit = defineEmits<{ hover: [slug: string | null] }>();
const { lang, t } = useLang();
const { bind, cover } = useCover(() => props.cabin.slug);

const name = computed(() => pick(props.cabin.name, lang.value));
const summary = computed(() => pick(props.cabin.summary, lang.value));
const category = computed(() => categoryOf(props.cabin.category));
const region = computed(() => regionOf(props.cabin.region));
const place = computed(() => (region.value ? pick(region.value.name, lang.value).text : pick(props.cabin.location, lang.value).text));
// Zero bedrooms (a hut with one room) is left out rather than shown as "0 soverom".
const facts = computed(() => {
  const c = props.cabin;
  return [
    c.sleeps ? t.value.sleeps(c.sleeps) : "",
    c.bedrooms ? t.value.bedrooms(c.bedrooms) : "",
    c.areaM2 ? t.value.area(c.areaM2) : "",
    c.minNights > 1 ? t.value.minNights(c.minNights) : "",
  ].filter(Boolean);
});
const other = (l: string) => (l !== lang.value ? l : undefined);
</script>

<template>
  <li
    :class="['cabin-card', category && `cat--${category.key}`, { 'is-active': active }]"
    :data-slug="cabin.slug"
    @mouseenter="emit('hover', cabin.slug)"
    @mouseleave="emit('hover', null)"
    @focusin="emit('hover', cabin.slug)"
    @focusout="emit('hover', null)"
  >
    <RouterLink class="cabin-card__link" :to="{ name: routeName('cabin', lang), params: { slug: cabin.slug }, query: linkQuery }">
      <div :ref="bind" class="cabin-card__media">
        <img
          v-if="cover"
          class="cabin-card__img"
          :src="photoSrc(cover.mime, cover.thumb)"
          alt=""
          :width="cover.width"
          :height="cover.height"
          decoding="async"
        >
        <div v-else-if="cover === null" class="cabin-card__placeholder">
          <svg viewBox="0 0 120 60" aria-hidden="true" focusable="false"><path d="M0 60 L34 22 L50 38 L78 8 L120 60 Z" /></svg>
          <span>{{ t.noPhoto }}</span>
        </div>
        <div v-else class="skeleton" aria-hidden="true" />
      </div>
      <div class="cabin-card__body">
        <p class="cabin-card__eyebrow">
          <span v-if="category" class="cabin-card__cat"><i class="swatch" aria-hidden="true" /><span class="cabin-card__cat-text">{{ pick(category.name, lang).text }}</span></span>
          <span v-if="place" class="cabin-card__place">{{ place }}</span>
        </p>
        <component :is="headingLevel || 'h3'" class="cabin-card__title" :lang="other(name.lang)">{{ name.text }}</component>
        <p v-if="summary.text" class="cabin-card__summary" :lang="other(summary.lang)">{{ summary.text }}</p>
        <ul v-if="facts.length" class="facts cabin-card__facts">
          <li v-for="f in facts" :key="f">{{ f }}</li>
        </ul>
        <p v-if="stay?.quote" class="cabin-card__price cabin-card__price--stay">
          <strong>{{ t.browse.stay.total(stay.quote.nights, formatNok(stay.quote.total, lang)) }}</strong>
          <span class="cabin-card__price-note">
            {{ t.browse.stay.perNight(formatNok(stay.quote.priceNight, lang)) }}<template v-if="stay.quote.cleaningFee"> · {{ t.browse.stay.inclCleaning }}</template>
          </span>
        </p>
        <p v-else-if="Number.isInteger(cabin.priceNight)" class="cabin-card__price">{{ t.priceFrom(formatNok(cabin.priceNight as number, lang)) }}</p>
      </div>
    </RouterLink>
  </li>
</template>
