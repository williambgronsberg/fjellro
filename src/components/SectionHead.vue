<script setup lang="ts">
/*
 * A centred section head in the thumbnail style: the mountain mark, an
 * ember eyebrow, the title with its last word in italic, and a lead.
 */
import { computed } from "vue";
import { splitLastWord } from "../lib/emphasis.ts";

const props = defineProps<{ id: string; eyebrow: string; title: string; lead?: string }>();
const parts = computed(() => splitLastWord(props.title));
</script>

<template>
  <header class="section__head section__head--centre">
    <svg class="section__mark" viewBox="-6 14 212 146" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
        <path d="M4 154 L76 46 L104 88 L136 24 L196 154" />
        <path d="M60 70 L76 82 L90 70 M120 56 L136 68 L152 56" />
      </g>
      <circle class="logo__sun" cx="170" cy="34" r="13" />
    </svg>
    <p class="section__eyebrow">{{ eyebrow }}</p>
    <h2 :id="id" class="section__title">{{ parts.before }}<em>{{ parts.word }}</em>{{ parts.after }}</h2>
    <p v-if="lead || $slots.default" class="section__lead">{{ lead }}<slot /></p>
  </header>
</template>
