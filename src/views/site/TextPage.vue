<script setup lang="ts">
/* About, contact and privacy: text the admin edits in the CMS, in a finished page layout. */
import { computed } from "vue";
import { useRoute } from "vue-router";
import { usePageMeta } from "../../lib/seo.ts";
import { useLang } from "../../composables/useLang.ts";
import { DEFAULT_PAGES, loadPage, useAsyncData } from "../../lib/data.ts";
import { pick, routeName } from "../../lib/i18n.ts";
import type { PageKey } from "../../lib/types.ts";
import ProseText from "../../components/ProseText.vue";
import "../../styles/home.css";

const route = useRoute();
const key = route.meta.page as PageKey;
const { lang, s, t } = useLang();
const { data } = useAsyncData(`page:${key}`, () => loadPage(key));
const page = computed(() => data.value || DEFAULT_PAGES[key]);
const title = computed(() => pick(page.value.title, lang.value));
const lead = computed(() => pick(page.value.lead, lang.value));
const body = computed(() => pick(page.value.body, lang.value));
const other = (l: string) => (l !== lang.value ? l : undefined);
/** A lead that starts with "Utkast" / "Draft" is a status line, shown as a badge. */
const isDraft = computed(() => /^(utkast|draft)\b/i.test(lead.value.text.trim()));
const hasAside = key === "about" || key === "contact";

usePageMeta({
  // "Om Fjellro" stays as it is; other titles get the site name.
  title: () => (/\bFjellro\b/.test(title.value.text) ? title.value.text : `${title.value.text} – Fjellro`),
  // The admin's lead, unless it is empty or a draft badge; then a fixed line per page.
  description: () => (!isDraft.value && lead.value.text) || t.value.seo.pageDescription[key as Exclude<PageKey, "home">],
});
</script>

<template>
  <header class="text-hero">
    <div class="text-hero__inner">
      <h1 class="page-title" :lang="other(title.lang)">{{ title.text }}</h1>
      <p v-if="lead.text && isDraft" class="draft-badge" :lang="other(lead.lang)">{{ lead.text }}</p>
      <p v-else-if="lead.text" class="page-lead" :lang="other(lead.lang)">{{ lead.text }}</p>
    </div>
  </header>

  <div class="text-page">
    <div :class="['text-page__grid', { 'text-page__grid--aside': hasAside }]">
      <div class="prose" :lang="other(body.lang)"><ProseText :text="body.text" /></div>
      <aside v-if="hasAside" class="text-page__aside">
        <div class="aside-card aside-card--dark on-dark">
          <h2>{{ s.textPage.ownersTitle }}</h2>
          <p>{{ s.textPage.ownersText }}</p>
          <p><RouterLink class="button button--small" to="/cms">{{ s.staff }}</RouterLink></p>
        </div>
      </aside>
    </div>
  </div>

  <section class="cta-band" aria-labelledby="cta-title">
    <div class="cta-band__inner">
      <div>
        <h2 id="cta-title">{{ s.textPage.ctaTitle }}</h2>
        <p>{{ s.textPage.ctaText }}</p>
      </div>
      <RouterLink class="button" :to="{ name: routeName('cabins', lang) }">{{ s.toCabins }}</RouterLink>
    </div>
  </section>
</template>
