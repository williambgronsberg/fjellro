<script setup lang="ts">
/*
 * Footer for every public page: one last view of the painted fjord with
 * the logo, then links on forest, then the ground line. See the design
 * manual's Footer component.
 */
import { computed } from "vue";
import type { RouteLocationRaw } from "vue-router";
import { useLang } from "../composables/useLang.ts";
import { toQuery } from "../lib/browse.ts";
import { CATEGORIES, REGIONS, type CategoryKey, type RegionKey } from "../lib/catalog.ts";
import { loadPage, useAsyncData } from "../lib/data.ts";
import { pick, routeName, type PageName } from "../lib/i18n.ts";
import FjellroLogo from "./FjellroLogo.vue";
import paint960webp from "../assets/footer/fjord-painting-960.webp";
import paint1920webp from "../assets/footer/fjord-painting-1920.webp";
import paint960jpg from "../assets/footer/fjord-painting-960.jpg";

defineProps<{ twin: RouteLocationRaw; other: string; otherName: string }>();

const { lang, s } = useLang();
const year = new Date().getFullYear();
const webpSet = `${paint960webp} 960w, ${paint1920webp} 1920w`;

/* Only what the admin has written on the contact page (its intro text) is shown here: nothing is made up. */
const contactPage = useAsyncData("page:contact", () => loadPage("contact"));
const contactText = computed(() => {
  const lead = contactPage.data.value?.lead;
  return lead ? pick(lead, lang.value) : null;
});

const FOOTER_CATEGORIES: CategoryKey[] = ["mountain", "coast", "lake", "forest"];
const FOOTER_REGIONS: RegionKey[] = ["jotunheimen", "telemark", "hardangervidda", "fjords", "lofoten"];

const to = (page: PageName) => ({ name: routeName(page, lang.value) });
const cabinsWith = (query: Record<string, string>) => ({ name: routeName("cabins", lang.value), query });
const categories = computed(() =>
  CATEGORIES.filter((c) => FOOTER_CATEGORIES.includes(c.key)).map((c) => ({
    key: c.key,
    name: pick(c.name, lang.value).text,
    to: cabinsWith(toQuery({ category: c.key }, lang.value)),
  })),
);
const regions = computed(() =>
  REGIONS.filter((r) => FOOTER_REGIONS.includes(r.key)).map((r) => ({
    key: r.key,
    name: pick(r.name, lang.value).text,
    to: cabinsWith(toQuery({ region: r.key }, lang.value)),
  })),
);
</script>

<template>
  <footer class="site-footer on-dark">
    <div class="site-footer__scene">
      <picture class="site-footer__paint">
        <source type="image/webp" :srcset="webpSet" sizes="100vw">
        <img :src="paint960jpg" alt="" width="1920" height="1080" loading="lazy" decoding="async">
      </picture>
      <div class="site-footer__view">
        <RouterLink class="site-footer__logo" :to="to('home')" :aria-label="s.logoLabel">
          <FjellroLogo />
        </RouterLink>
        <p class="site-footer__tagline">{{ s.footer.taglineStart }}<em>{{ s.footer.taglineEm }}</em>{{ s.footer.taglineEnd }}</p>
        <p class="site-footer__cta"><RouterLink class="button" :to="to('cabins')">{{ s.footer.cta }}</RouterLink></p>
      </div>
    </div>

    <div class="site-footer__links">
      <div class="site-footer__about">
        <svg class="site-footer__mark" viewBox="-6 14 212 146" aria-hidden="true" focusable="false">
          <g fill="none" stroke="currentColor" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">
            <path d="M4 154 L76 46 L104 88 L136 24 L196 154" />
            <path d="M60 70 L76 82 L90 70 M120 56 L136 68 L152 56" />
          </g>
          <circle class="logo__sun" cx="170" cy="34" r="13" />
        </svg>
        <p>{{ s.footer.about }}</p>
        <p v-if="contactText" class="site-footer__contact" :lang="contactText.lang !== lang ? contactText.lang : undefined">{{ contactText.text }}</p>
        <p class="site-footer__contact-note">{{ s.footer.contactCabin }} <RouterLink :to="to('contact')">{{ s.footer.contactLink }}</RouterLink></p>
      </div>
      <nav aria-labelledby="footer-cabins">
        <h2 id="footer-cabins">{{ s.footer.cabins }}</h2>
        <ul>
          <li v-for="c in categories" :key="c.key"><RouterLink :to="c.to">{{ c.name }}</RouterLink></li>
          <li><RouterLink :to="to('cabins')">{{ s.footer.allCabins }}</RouterLink></li>
        </ul>
      </nav>
      <nav aria-labelledby="footer-regions">
        <h2 id="footer-regions">{{ s.footer.regions }}</h2>
        <ul>
          <li v-for="r in regions" :key="r.key"><RouterLink :to="r.to">{{ r.name }}</RouterLink></li>
        </ul>
      </nav>
      <nav aria-labelledby="footer-brand">
        <h2 id="footer-brand">{{ s.footer.brand }}</h2>
        <ul>
          <li><RouterLink :to="to('about')">{{ s.nav.about }}</RouterLink></li>
          <li><RouterLink :to="to('contact')">{{ s.nav.contact }}</RouterLink></li>
          <li><RouterLink to="/cms">{{ s.staff }}</RouterLink></li>
          <li><RouterLink :to="to('privacy')">{{ s.privacy }}</RouterLink></li>
        </ul>
      </nav>
    </div>

    <div class="site-footer__base">
      <p><span class="site-footer__window" aria-hidden="true" />© {{ year }} Fjellro · {{ s.footer.baseline }}</p>
      <nav :aria-label="s.footer.other">
        <RouterLink :to="twin" :hreflang="other" :lang="other">{{ otherName }}</RouterLink>
        <a href="#main">{{ s.footer.toTop }}&nbsp;<span aria-hidden="true">↑</span></a>
      </nav>
    </div>
  </footer>
</template>
