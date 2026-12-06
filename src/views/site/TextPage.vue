<script setup lang="ts">
/* About, contact and privacy: text the admin edits in the CMS. */
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { DEFAULT_PAGES, loadPage, useAsyncData } from "../../lib/data.ts";
import { pick } from "../../lib/i18n.ts";
import type { PageKey } from "../../lib/types.ts";
import ProseText from "../../components/ProseText.vue";

const route = useRoute();
const key = route.meta.page as PageKey;
const { lang } = useLang();
const { data } = useAsyncData(`page:${key}`, () => loadPage(key));
const page = computed(() => data.value || DEFAULT_PAGES[key]);
const title = computed(() => pick(page.value.title, lang.value));
const lead = computed(() => pick(page.value.lead, lang.value));
const body = computed(() => pick(page.value.body, lang.value));
const other = (l: string) => (l !== lang.value ? l : undefined);

useHead({
  title: () => `${title.value.text} – Fjellro`,
  meta: [{ name: "description", content: () => lead.value.text || undefined }],
});
</script>

<template>
  <section class="section page-intro">
    <div class="section__inner section__inner--narrow">
      <h1 class="page-title" :lang="other(title.lang)">{{ title.text }}</h1>
      <p v-if="lead.text" class="page-lead" :lang="other(lead.lang)">{{ lead.text }}</p>
      <div class="prose" :lang="other(body.lang)"><ProseText :text="body.text" /></div>
    </div>
  </section>
</template>
