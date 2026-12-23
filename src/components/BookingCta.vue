<script setup lang="ts">
/* Takes the guest to the calendar, or to the request form once dates are picked. */
import { computed } from "vue";
import { strings } from "../lib/i18n.ts";
import type { Lang } from "../lib/types.ts";

const props = defineProps<{ lang: Lang; hasStay: boolean; short?: boolean }>();
const t = computed(() => strings[props.lang].cabinPage);
const label = computed(() => (props.hasStay ? (props.short ? t.value.bookNow : t.value.continueBooking) : t.value.pickDates));

function go() {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = calm ? "auto" : "smooth";
  if (props.hasStay) {
    const form = document.getElementById("request");
    if (form) {
      form.scrollIntoView({ behavior, block: "start" });
      document.getElementById("f-name")?.focus({ preventScroll: true });
      return;
    }
  }
  const target = document.getElementById("calendar") || document.getElementById("booking");
  target?.scrollIntoView({ behavior, block: "start" });
  target?.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus({ preventScroll: true });
}
</script>

<template>
  <a class="button booking-cta" :href="hasStay ? '#request' : '#booking'" @click.prevent="go">{{ label }}</a>
</template>
