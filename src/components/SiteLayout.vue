<script setup lang="ts">
/* Header (logo, navigation, language switch) and footer for every public page. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useLang } from "../composables/useLang.ts";
import { translateQuery, translateStayQuery } from "../lib/browse.ts";
import { routeName } from "../lib/i18n.ts";
import FjellroLogo from "./FjellroLogo.vue";
import SiteFooter from "./SiteFooter.vue";

const route = useRoute();
const { lang, s } = useLang();
const other = computed(() => (lang.value === "nb" ? "en" : "nb"));
const onHero = computed(() => route.meta.page === "home");
/* The prerendered HTML has no query or hash, so the twin link only picks them up once mounted: Vue does not patch attributes that differ on hydration. */
const mounted = ref(false);
const twin = computed(() => {
  const page = route.meta.page;
  if (!page) return { name: routeName("home", other.value) };
  const base = { name: routeName(page, other.value), params: route.params };
  if (!mounted.value) return base;
  const query = page === "cabins" ? translateQuery(route.query, lang.value, other.value) : page === "cabin" ? translateStayQuery(route.query, lang.value, other.value) : undefined;
  return { ...base, hash: route.hash, query };
});
const to = (page: "home" | "cabins" | "about" | "contact" | "privacy") => ({ name: routeName(page, lang.value) });
const navItems = computed(() => (["cabins", "about", "contact"] as const).map((page) => ({ page, label: s.value.nav[page], minor: page !== "cabins" })));
const current = (page: string) => route.meta.page === page || (page === "cabins" && route.meta.page === "cabin");

/* The bar gets a background once the page has moved, and the home page's transparent header over the hero is only for the very top.
   On the list page the header slides away while reading down (phones) so the search bar can have the top; scrolling up brings it back. */
const scrolled = ref(false);
const tucked = ref(false);
let lastY = 0;
const onScroll = () => {
  const y = window.scrollY;
  scrolled.value = y > 8;
  const canTuck = route.meta.page === "cabins" && y > 240;
  if (!canTuck) tucked.value = false;
  else if (y > lastY + 6) tucked.value = true;
  else if (y < lastY - 6) tucked.value = false;
  lastY = y;
};
watch(tucked, (v) => document.documentElement.classList.toggle("header-tucked", v));
watch(() => route.fullPath, () => { tucked.value = false; lastY = window.scrollY; });
onMounted(() => {
  mounted.value = true;
  lastY = window.scrollY;
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
});
onBeforeUnmount(() => {
  window.removeEventListener("scroll", onScroll);
  document.documentElement.classList.remove("header-tucked");
});
</script>

<template>
  <a class="skip-link" href="#main">{{ s.skip }}</a>
  <div class="site-top" :class="{ 'site-top--hero': onHero, 'site-top--wide': route.meta.page === 'cabins', 'is-scrolled': scrolled, 'is-tucked': tucked }" @focusin="tucked = false">
    <header class="site-header">
      <RouterLink class="wordmark" :to="to('home')" :aria-label="s.logoLabel"><FjellroLogo /></RouterLink>
      <nav class="site-nav" :aria-label="s.nav.label">
        <ul>
          <li v-for="item in navItems" :key="item.page" :class="{ 'site-nav__minor': item.minor }">
            <RouterLink :to="to(item.page)" :aria-current="current(item.page) ? 'page' : undefined">{{ item.label }}</RouterLink>
          </li>
        </ul>
        <RouterLink class="lang-switch" :to="twin" :hreflang="other" :lang="other">{{ s.other }}</RouterLink>
      </nav>
    </header>
  </div>
  <main id="main" tabindex="-1">
    <slot />
  </main>
  <SiteFooter :twin="twin" :other="other" :other-name="s.other" />
</template>
