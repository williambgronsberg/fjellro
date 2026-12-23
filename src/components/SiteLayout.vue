<script setup lang="ts">
/* Header, navigation, language switch and footer for every public page. */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useLang } from "../composables/useLang.ts";
import { toQuery, translateQuery, translateStayQuery } from "../lib/browse.ts";
import { CATEGORIES } from "../lib/catalog.ts";
import { loadPage, useAsyncData } from "../lib/data.ts";
import { pick, routeName } from "../lib/i18n.ts";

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
const year = new Date().getFullYear();

const categories = computed(() =>
  CATEGORIES.map((c) => ({ key: c.key, name: pick(c.name, lang.value), to: { name: routeName("cabins", lang.value), query: toQuery({ category: c.key }, lang.value) } })),
);

/* Only what the admin has written on the contact page (its intro text) is shown in the footer: nothing is made up here. */
const contactPage = useAsyncData("page:contact", () => loadPage("contact"));
const contactText = computed(() => {
  const lead = contactPage.data.value?.lead;
  return lead ? pick(lead, lang.value) : null;
});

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
      <RouterLink class="wordmark" :to="to('home')">Fjellro</RouterLink>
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
  <footer class="site-footer on-dark" :aria-label="s.footer.label">
    <div class="site-footer__inner">
      <div class="site-footer__brand">
        <RouterLink class="wordmark wordmark--footer" :to="to('home')">Fjellro</RouterLink>
        <p>{{ s.footer.about }}</p>
      </div>
      <nav class="site-footer__col" aria-labelledby="f-explore">
        <h2 id="f-explore" class="site-footer__title">{{ s.footer.explore }}</h2>
        <ul>
          <li><RouterLink :to="to('cabins')">{{ s.footer.allCabins }}</RouterLink></li>
          <li v-for="c in categories" :key="c.key"><RouterLink :to="c.to" :lang="c.name.lang !== lang ? c.name.lang : undefined">{{ c.name.text }}</RouterLink></li>
        </ul>
      </nav>
      <nav class="site-footer__col" aria-labelledby="f-company">
        <h2 id="f-company" class="site-footer__title">{{ s.footer.company }}</h2>
        <ul>
          <li><RouterLink :to="to('about')">{{ s.nav.about }}</RouterLink></li>
          <li><RouterLink :to="to('contact')">{{ s.nav.contact }}</RouterLink></li>
          <li><RouterLink :to="to('privacy')">{{ s.privacy }}</RouterLink></li>
          <li><RouterLink to="/cms">{{ s.staff }}</RouterLink></li>
          <li><RouterLink :to="twin" :hreflang="other" :lang="other">{{ s.other }}</RouterLink></li>
        </ul>
      </nav>
      <div class="site-footer__col">
        <h2 class="site-footer__title">{{ s.footer.contactTitle }}</h2>
        <p v-if="contactText" class="site-footer__contact" :lang="contactText.lang !== lang ? contactText.lang : undefined">{{ contactText.text }}</p>
        <p>{{ s.footer.contactCabin }}</p>
        <p><RouterLink class="site-footer__more" :to="to('contact')">{{ s.footer.contactLink }}</RouterLink></p>
      </div>
    </div>
    <p class="site-footer__legal">© {{ year }} Fjellro. {{ s.footer.rights }}</p>
  </footer>
</template>
