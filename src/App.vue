<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useHead } from "@unhead/vue";
import SiteLayout from "./components/SiteLayout.vue";

const route = useRoute();
useHead({
  htmlAttrs: { lang: () => (route.meta.lang === "en" ? "en" : "nb") },
  meta: [
    // Same as index.html: otherwise the head library's default viewport (without viewport-fit) replaces it in prerendered pages.
    { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
    { name: "robots", content: () => (route.meta.noindex ? "noindex" : undefined) },
  ],
});
const isCms = computed(() => Boolean(route.meta.cms));
</script>

<template>
  <RouterView v-if="isCms" />
  <SiteLayout v-else>
    <RouterView v-slot="{ Component }">
      <component :is="Component" :key="route.path" />
    </RouterView>
  </SiteLayout>
</template>
