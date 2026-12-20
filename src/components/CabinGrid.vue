<script setup lang="ts">
/* A list of cabin cards, showing the first `step` and then more on request (no infinite scroll). */
import { computed, ref, watch } from "vue";
import { useLang } from "../composables/useLang.ts";
import type { CabinSummary } from "../lib/data.ts";
import CabinCard from "./CabinCard.vue";

const props = withDefaults(defineProps<{ cabins: CabinSummary[]; headingLevel?: "h2" | "h3"; step?: number; activeSlug?: string | null; paged?: boolean }>(), {
  step: 24,
  paged: true,
  headingLevel: "h3",
  activeSlug: null,
});
const emit = defineEmits<{ hover: [slug: string | null] }>();
const { t } = useLang();
const shown = ref(props.step);
// A new list (filters changed) starts from the first page again.
watch(() => props.cabins, () => (shown.value = props.step));
const visible = computed(() => (props.paged ? props.cabins.slice(0, shown.value) : props.cabins));
const left = computed(() => props.cabins.length - visible.value.length);
</script>

<template>
  <div class="cabin-list">
    <ul class="cabin-grid">
      <CabinCard
        v-for="cabin in visible"
        :key="cabin.slug"
        :cabin="cabin"
        :heading-level="headingLevel"
        :active="activeSlug === cabin.slug"
        @hover="emit('hover', $event)"
      />
    </ul>
    <div v-if="left > 0" class="cabin-list__more">
      <p class="muted">{{ t.browse.showing(visible.length, cabins.length) }}</p>
      <button type="button" class="button button--ghost" @click="shown += step">{{ t.browse.showMore(left) }}</button>
    </div>
  </div>
</template>
