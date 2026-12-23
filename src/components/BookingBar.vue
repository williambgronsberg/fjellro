<script setup lang="ts">
/*
 * Fixed bottom bar on phones: the price (or the stay's total) and one
 * button. It hides while the booking section or the footer is on screen, and
 * once the booking section has been scrolled past (related cabins, footer).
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
const seen = new Set<Element>();

onMounted(() => {
  if (!("IntersectionObserver" in window)) return;
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        // In view, or already scrolled past (its bottom edge is above the viewport).
        const passed = !e.isIntersecting && e.boundingClientRect.bottom <= 0;
        if (e.isIntersecting || passed) seen.add(e.target);
        else seen.delete(e.target);
      }
      hidden.value = seen.size > 0;
    },
    // The bar is about 5rem tall: count the booking section as "in view" only once it reaches the bar.
    { rootMargin: "0px 0px -80px 0px" },
  );
  for (const el of [document.getElementById("booking"), document.querySelector("footer")]) if (el) observer.observe(el);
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
