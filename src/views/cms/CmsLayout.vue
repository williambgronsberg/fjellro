<script setup lang="ts">
/* CMS frame: sign-in gate, navigation, toast. Norwegian only; never prerendered. */
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useHead } from "@unhead/vue";
import { canRead, usingEmulator } from "../../lib/firebase.ts";
import { session, signIn, signOut, startSession } from "../../cms/session.ts";
import { counts, refreshCounts } from "../../cms/counts.ts";
import { errorText, toast } from "../../cms/toast.ts";
import CmsConfirm from "./CmsConfirm.vue";
import "../../styles/cms.css";

const route = useRoute();
const mounted = ref(false);
const signingIn = ref(false);
const main = ref<HTMLElement | null>(null);
const menuOpen = ref(false);
const menuButton = ref<HTMLButtonElement | null>(null);

/** Escape closes the open menu and returns focus to its button. */
function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  menuButton.value?.focus();
}

useHead({ title: "Fjellro – for hytteeiere" });

// GitHub Pages can't send frame-ancestors, so refuse to run inside a frame
// (another site could overlay the CMS to trick an owner into clicking).
const framed = ref(false);
const cmsUrl = `${import.meta.env.BASE_URL}cms`;

onMounted(() => {
  framed.value = window.top !== window.self;
  mounted.value = true;
  if (canRead && !framed.value) startSession();
});

async function login() {
  signingIn.value = true;
  try {
    await signIn();
  } catch (err) {
    session.message = errorText(err);
  } finally {
    signingIn.value = false;
  }
}

const links = computed(() => [
  { to: "/cms", label: "Oversikt", exact: true, count: 0 },
  { to: "/cms/bookinger", label: "Bookinger", count: counts.waiting, what: "venter på svar" },
  { to: "/cms/utboks", label: "Utboks", count: counts.unsent, what: "ikke sendt" },
  { to: "/cms/betaling", label: "Betaling", count: 0 },
  ...(session.isAdmin ? [{ to: "/cms/eiere", label: "Eiere", count: 0 }, { to: "/cms/sider", label: "Sidetekster", count: 0 }] : []),
]);
const blocked = computed(() => Boolean(route.meta.admin) && !session.isAdmin);

// Move focus to the new view's heading after navigation, for screen readers.
watch(
  () => route.path,
  () => {
    menuOpen.value = false;
    if (session.signedIn && !session.denied) refreshCounts();
    requestAnimationFrame(() => main.value?.querySelector<HTMLElement>("h1")?.focus());
  },
);
watch(
  () => session.signedIn && !session.denied,
  (ok) => ok && refreshCounts(true),
  { immediate: true },
);
</script>

<template>
  <div class="cms">
    <a class="skip-link" href="#cms-main">Hopp til innhold</a>
    <header class="cms-header" @keydown.esc="closeMenu">
      <RouterLink class="cms-wordmark" to="/cms">Fjellro <span>for hytteeiere</span></RouterLink>
      <button v-if="session.signedIn && !session.denied" ref="menuButton" class="cms-menu-button" type="button" :aria-expanded="menuOpen" aria-controls="cms-menu" @click="menuOpen = !menuOpen">
        {{ menuOpen ? "Lukk" : "Meny" }}<span v-if="counts.waiting + counts.unsent" class="cms-count" aria-hidden="true">{{ counts.waiting + counts.unsent }}</span>
      </button>
      <div id="cms-menu" :class="['cms-menu', { 'is-open': menuOpen }]">
        <nav v-if="session.signedIn && !session.denied" class="cms-nav" aria-label="CMS">
          <RouterLink v-for="l in links" :key="l.to" :to="l.to" :exact-active-class="l.exact ? 'is-active' : ''" :active-class="l.exact ? '' : 'is-active'">
            {{ l.label }}<span v-if="l.count" class="cms-count" :aria-label="`${l.count} ${l.what}`">{{ l.count }}</span>
          </RouterLink>
        </nav>
        <div v-if="session.signedIn" class="cms-user">
          <span class="cms-user__name">{{ session.name || session.email }}<span v-if="session.isAdmin" class="cms-badge">admin</span></span>
          <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="signOut">Logg ut</button>
        </div>
      </div>
    </header>
    <div v-if="usingEmulator" class="cms-banner" role="region" aria-label="Testmodus">Testmodus: koblet til lokale Firebase-emulatorer. Ingenting her er ekte data.</div>

    <main id="cms-main" ref="main" class="cms-main" tabindex="-1">
      <template v-if="framed">
        <h1 class="cms-title" tabindex="-1">Åpne CMS-et direkte</h1>
        <p>Av sikkerhetshensyn virker ikke CMS-et inne i en annen side. <a :href="cmsUrl" target="_top">Åpne det i et eget vindu</a>.</p>
      </template>
      <p v-else-if="!mounted || (canRead && !session.ready)" class="muted" role="status">Laster …</p>

      <template v-else-if="!canRead">
        <h1 class="cms-title" tabindex="-1">Ikke koblet til</h1>
        <p class="cms-notice">Nettstedet er ikke koblet til Firebase ennå (mangler VITE_FIREBASE_*-innstillingene).</p>
      </template>

      <template v-else-if="!session.signedIn">
        <h1 class="cms-title" tabindex="-1">Logg inn</h1>
        <p class="cms-lead">Her redigerer hytteeiere hyttene sine og svarer på bookinger. Tilgang gis bare etter invitasjon.</p>
        <p v-if="session.message" class="cms-notice" role="alert">{{ session.message }}</p>
        <button class="cms-button" type="button" :disabled="signingIn" @click="login">Logg inn med Google</button>
      </template>

      <template v-else-if="session.denied">
        <h1 class="cms-title" tabindex="-1">Ingen tilgang</h1>
        <p>Kontoen <strong>{{ session.email }}</strong> er ikke invitert som hytteeier.</p>
        <p>Be administratoren om å legge deg til, og logg inn igjen etterpå.</p>
      </template>

      <template v-else-if="blocked">
        <h1 class="cms-title" tabindex="-1">Ingen tilgang</h1>
        <p>Denne siden er bare for administratoren. <RouterLink to="/cms">Til oversikten</RouterLink></p>
      </template>

      <RouterView v-else v-slot="{ Component }">
        <component :is="Component" :key="route.path" />
      </RouterView>
    </main>

    <CmsConfirm />
    <div :class="['cms-toast', { 'is-visible': toast.visible }]" :data-tone="toast.tone" role="status" aria-live="polite">{{ toast.text }}</div>
  </div>
</template>
