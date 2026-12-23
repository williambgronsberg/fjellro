<script setup lang="ts">
/* Price box: nightly price before dates are picked, the full breakdown after. */
import { computed } from "vue";
import { formatNok, type Quote } from "../lib/core.ts";
import { strings } from "../lib/i18n.ts";
import type { Cabin, Lang } from "../lib/types.ts";

const props = defineProps<{ cabin: Cabin; lang: Lang; quote: Quote | null; live?: boolean }>();
const t = computed(() => strings[props.lang]);
const f = computed(() => t.value.form);
const bookable = computed(() => Number.isInteger(props.cabin.priceNight));
const nok = (n: number) => formatNok(n, props.lang);
</script>

<template>
  <div class="price" :aria-live="live ? 'polite' : undefined">
    <h3 class="price__title">{{ f.priceTitle }}</h3>
    <p v-if="!bookable">{{ f.noPrice }}</p>
    <template v-else>
      <dl>
        <template v-if="quote">
          <div><dt>{{ f.nights(quote.nights, nok(quote.priceNight)) }}</dt><dd>{{ nok(quote.nights * quote.priceNight) }}</dd></div>
          <div v-if="quote.cleaningFee"><dt>{{ t.cleaningFee }}</dt><dd>{{ nok(quote.cleaningFee) }}</dd></div>
          <div class="price__total"><dt>{{ f.total }}</dt><dd>{{ nok(quote.total) }}</dd></div>
        </template>
        <template v-else>
          <div><dt>{{ t.perNight }}</dt><dd>{{ nok(cabin.priceNight as number) }}</dd></div>
          <div v-if="cabin.cleaningFee"><dt>{{ t.cleaningFee }}</dt><dd>{{ nok(cabin.cleaningFee) }}</dd></div>
        </template>
      </dl>
      <p v-if="!quote" class="price__hint">{{ t.cabinPage.noDatesYet }}</p>
      <p class="muted">{{ f.priceNote }}</p>
    </template>
  </div>
</template>
