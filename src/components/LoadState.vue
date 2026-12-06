<script setup lang="ts">
/* Loading / error states for useAsyncData. */
import { useLang } from "../composables/useLang.ts";
import NoticeBox from "./NoticeBox.vue";

defineProps<{ pending: boolean; error: "" | "load" | "config" }>();
defineEmits<{ retry: [] }>();
const { t } = useLang();
</script>

<template>
  <p v-if="pending" class="muted" role="status">{{ t.loading }}</p>
  <NoticeBox v-else-if="error === 'config'" tone="error"><p>{{ t.notConfigured }}</p></NoticeBox>
  <NoticeBox v-else-if="error === 'load'" tone="error" :action="t.retry" @action="$emit('retry')"><p>{{ t.loadError }}</p></NoticeBox>
</template>
