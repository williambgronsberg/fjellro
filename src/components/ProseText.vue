<script setup lang="ts">
/* Plain CMS text as paragraphs: blank lines split paragraphs, newlines become <br>. Never HTML. */
import { computed } from "vue";
import { paragraphs } from "../lib/data.ts";

const props = defineProps<{ text: string | null | undefined }>();
const paras = computed(() => paragraphs(props.text));
</script>

<template>
  <p v-for="(para, i) in paras" :key="i">
    <template v-for="(line, j) in para" :key="j"><br v-if="j > 0">{{ line }}</template>
  </p>
</template>
