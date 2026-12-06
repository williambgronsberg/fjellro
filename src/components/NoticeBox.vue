<script setup lang="ts">
defineProps<{ tone?: "info" | "error"; action?: string }>();
defineEmits<{ action: [] }>();
</script>

<template>
  <div :class="['notice', `notice--${tone || 'info'}`]" :role="tone === 'error' ? 'alert' : 'status'">
    <slot />
    <button v-if="action" class="button button--ghost button--small" type="button" @click="$emit('action')">{{ action }}</button>
  </div>
</template>
