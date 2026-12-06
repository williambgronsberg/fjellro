<script setup lang="ts">
import { computed } from "vue";
import { useLang } from "../composables/useLang.ts";
import { formatNok, minNightsOf } from "../lib/core.ts";
import { photoSrc, type CabinWithCover } from "../lib/data.ts";
import { pick, routeName } from "../lib/i18n.ts";
import FactsList from "./FactsList.vue";

const props = defineProps<{ cabin: CabinWithCover; headingLevel?: "h2" | "h3" }>();
const { lang, t } = useLang();
const name = computed(() => pick(props.cabin.name, lang.value));
const location = computed(() => pick(props.cabin.location, lang.value));
const summary = computed(() => pick(props.cabin.summary, lang.value));
const other = (l: string) => (l !== lang.value ? l : undefined);
</script>

<template>
  <li class="cabin-card">
    <RouterLink class="cabin-card__link" :to="{ name: routeName('cabin', lang), params: { slug: cabin.slug } }">
      <div class="cabin-card__media">
        <img
          v-if="cabin.cover"
          :src="photoSrc(cabin.cover.mime, cabin.cover.thumb)"
          :alt="pick(cabin.cover.alt, lang).text"
          :width="cabin.cover.width"
          :height="cabin.cover.height"
          loading="lazy"
          decoding="async"
        >
        <div v-else class="cabin-card__placeholder"><span>{{ t.noPhoto }}</span></div>
      </div>
      <div class="cabin-card__body">
        <component :is="headingLevel || 'h3'" class="cabin-card__title" :lang="other(name.lang)">{{ name.text }}</component>
        <p v-if="location.text" class="cabin-card__location" :lang="other(location.lang)">{{ location.text }}</p>
        <p v-if="summary.text" class="cabin-card__summary" :lang="other(summary.lang)">{{ summary.text }}</p>
        <FactsList :cabin="cabin" />
        <p v-if="Number.isInteger(cabin.priceNight)" class="cabin-card__price">
          {{ t.fromPrice(formatNok(cabin.priceNight as number, lang)) }}
          <span class="muted"> · {{ t.minNights(minNightsOf(cabin)) }}</span>
        </p>
      </div>
    </RouterLink>
  </li>
</template>
