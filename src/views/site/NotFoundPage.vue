<script setup lang="ts">
/*
 * GitHub Pages serves this page (prerendered as 404.html) for any path it has
 * no file for, for example a cabin published after the last build. The app then
 * routes the real URL, so until it has mounted we show a neutral loading state
 * and never flash "page not found". Only a URL that really matches nothing
 * ends up here once mounted.
 */
import { onMounted, ref } from "vue";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { routeName } from "../../lib/i18n.ts";
import "../../styles/home.css";

const { lang, s } = useLang();
const ready = ref(false);
onMounted(() => (ready.value = true));

useHead({ title: () => (ready.value ? `${s.value.notFoundTitle} – Fjellro` : "Fjellro") });
</script>

<template>
  <section v-if="!ready" class="not-found not-found--loading">
    <p role="status">{{ s.notFoundLoading }}</p>
  </section>
  <section v-else class="not-found" aria-labelledby="nf-title">
    <div class="not-found__inner">
      <p class="not-found__code" aria-hidden="true">404</p>
      <h1 id="nf-title" class="page-title">{{ s.notFoundTitle }}</h1>
      <p class="page-lead">{{ s.notFoundText }}</p>
      <p class="not-found__actions">
        <RouterLink class="button" :to="{ name: routeName('cabins', lang) }">{{ s.toCabins }}</RouterLink>
        <RouterLink class="button button--ghost" :to="{ name: routeName('home', lang) }">{{ s.toFront }}</RouterLink>
      </p>
      <p class="not-found__hint">{{ s.notFoundHint }}</p>
    </div>
  </section>
</template>
