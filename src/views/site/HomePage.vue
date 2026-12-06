<script setup lang="ts">
import { computed } from "vue";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { DEFAULT_PAGES, loadPage, useAsyncData } from "../../lib/data.ts";
import { pick } from "../../lib/i18n.ts";
import HeroScene from "../../components/HeroScene.vue";
import CabinGrid from "../../components/CabinGrid.vue";
import ProseText from "../../components/ProseText.vue";

const { lang, s } = useLang();
const { data } = useAsyncData("page:home", () => loadPage("home"));
const page = computed(() => data.value || DEFAULT_PAGES.home);
const title = computed(() => pick(page.value.title, lang.value));
const lead = computed(() => pick(page.value.lead, lang.value));
const body = computed(() => pick(page.value.body, lang.value));
const other = (l: string) => (l !== lang.value ? l : undefined);

useHead({
  title: () => s.value.siteTitle,
  meta: [{ name: "description", content: () => s.value.siteDescription }],
});
</script>

<template>
  <HeroScene
    :eyebrow="s.hero.eyebrow"
    :title="title.text"
    :title-lang="other(title.lang)"
    :lead="lead.text"
    :cta="s.hero.cta"
    cta-href="#hytter"
  />
  <section id="hytter" class="section section--dark on-dark" aria-labelledby="hytter-title">
    <div class="section__inner">
      <h2 id="hytter-title" class="section__title">{{ s.cabinsTitle }}</h2>
      <div v-if="body.text" class="prose prose--on-dark" :lang="other(body.lang)"><ProseText :text="body.text" /></div>
      <CabinGrid heading-level="h3" />
    </div>
  </section>
</template>
