<script setup lang="ts">
/*
 * Fixed bottom bar on phones: the price (or the stay's total) and one
 * button. It hides while the footer is on screen.
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { formatNok, type Quote } from "../lib/core.ts";
import { strings } from "../lib/i18n.ts";
import type { Cabin, Lang } from "../lib/types.ts";
import BookingCta from "./BookingCta.vue";
import "../styles/booking.css";

const props = defineProps<{ cabin: Cabin; lang: Lang; quote: Quote | null }>();
const t = computed(() => strings[props.lang]);
const hidden = ref(false);
let observer: IntersectionObserver | undefined;

onMounted(() => {
  if (!("IntersectionObserver" in window)) return;
  const footer = document.querySelector("footer");
  if (!footer) return;
  observer = new IntersectionObserver(([e]) => (hidden.value = e.isIntersecting));
  observer.observe(footer);
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div v-if="Number.isInteger(cabin.priceNight)" :class="['booking-bar', { 'is-hidden': hidden }]" role="region" :aria-label="t.cabinPage.bookBar" :inert="hidden || undefined">
    <p v-if="quote" class="booking-bar__price" aria-live="polite">
      <strong>{{ formatNok(quote.total, lang) }}</strong>
      <span>{{ t.cabinPage.totalFor(quote.nights) }}</span>
    </p>
    <p v-else class="booking-bar__price">
      <span>{{ t.cabinPage.from }}</span>
      <strong>{{ formatNok(cabin.priceNight as number, lang) }}</strong>
      <span>/ {{ t.perNight.replace(/^per /, "") }}</span>
    </p>
    <BookingCta :lang="lang" :has-stay="quote !== null" short />
  </div>
</template>
