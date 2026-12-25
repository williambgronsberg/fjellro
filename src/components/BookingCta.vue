<script setup lang="ts">
/* Opens the booking card: a link to #booking on the same page (CabinPage shows the card for that hash). */
import { computed } from "vue";
import { useRoute } from "vue-router";
import { strings } from "../lib/i18n.ts";
import type { Lang } from "../lib/types.ts";

const props = defineProps<{ lang: Lang; hasStay: boolean; short?: boolean }>();
const route = useRoute();
const t = computed(() => strings[props.lang].cabinPage);
const label = computed(() => (props.hasStay ? (props.short ? t.value.bookNow : t.value.continueBooking) : t.value.pickDates));
</script>

<template>
  <RouterLink class="button booking-cta" :to="{ query: route.query, hash: '#booking' }" aria-haspopup="dialog">{{ label }}</RouterLink>
</template>
