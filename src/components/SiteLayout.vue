<script setup lang="ts">
/* Header, navigation, language switch and footer for every public page. */
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useLang } from "../composables/useLang.ts";
import { translateQuery } from "../lib/browse.ts";
import { routeName } from "../lib/i18n.ts";

const route = useRoute();
const { lang, s } = useLang();
const other = computed(() => (lang.value === "nb" ? "en" : "nb"));
const onHero = computed(() => route.meta.page === "home");
const twin = computed(() => {
  const page = route.meta.page;
  return page
    ? { name: routeName(page, other.value), params: route.params, hash: route.hash, query: page === "cabins" ? translateQuery(route.query, lang.value, other.value) : undefined }
    : { name: routeName("home", other.value) };
});
const to = (page: "home" | "cabins" | "about" | "contact" | "privacy") => ({ name: routeName(page, lang.value) });
const navItems = computed(() => (["cabins", "about", "contact"] as const).map((page) => ({ page, label: s.value.nav[page] })));
const current = (page: string) => route.meta.page === page || (page === "cabins" && route.meta.page === "cabin");
const year = new Date().getFullYear();
</script>

<template>
  <a class="skip-link" href="#main">{{ s.skip }}</a>
  <header class="site-header" :class="{ 'site-header--page': !onHero }">
    <RouterLink class="wordmark" :to="to('home')">Fjellro</RouterLink>
    <nav class="site-nav" :aria-label="s.nav.label">
      <ul>
        <li v-for="item in navItems" :key="item.page">
          <RouterLink :to="to(item.page)" :aria-current="current(item.page) ? 'page' : undefined">{{ item.label }}</RouterLink>
        </li>
      </ul>
      <RouterLink class="lang-switch" :to="twin" :hreflang="other" :lang="other" :aria-label="s.otherLabel">{{ s.other }}</RouterLink>
    </nav>
  </header>
  <main id="main" tabindex="-1">
    <slot />
  </main>
  <footer class="site-footer on-dark">
    <p>
      © {{ year }} Fjellro ·
      <RouterLink :to="to('privacy')">{{ s.privacy }}</RouterLink> ·
      <RouterLink to="/cms">{{ s.staff }}</RouterLink>
    </p>
  </footer>
</template>
