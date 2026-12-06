<script setup lang="ts">
/* Admin: text of the front page, about, contact and privacy pages. */
import { reactive, ref } from "vue";
import { getPage, savePage } from "../../cms/api.ts";
import { attempt } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";
import { DEFAULT_PAGES } from "../../lib/data.ts";
import type { PageKey, SitePage } from "../../lib/types.ts";
import I18nInput from "./I18nInput.vue";

const KEYS: { key: PageKey; label: string; hint: string }[] = [
  { key: "home", label: "Forsiden", hint: "Tittel og ingress vises i toppbildet. Brødteksten vises over hyttene." },
  { key: "about", label: "Om oss", hint: "" },
  { key: "contact", label: "Kontakt", hint: "" },
  { key: "privacy", label: "Personvern", hint: "Personvernerklæringen må skrives før nettstedet tas i bruk. Teksten er en plassholder." },
];
const active = ref<PageKey>("home");
const forms = reactive({} as Record<PageKey, SitePage>);
const saving = ref(false);

const { loading, error } = useLoad(async () => {
  for (const { key } of KEYS) {
    const page = (await getPage(key)) || DEFAULT_PAGES[key];
    forms[key] = { title: { ...page.title }, lead: { ...page.lead }, body: { ...page.body } };
  }
  return true;
});

async function save() {
  const f = forms[active.value];
  const clean = (v: { nb: string; en: string }) => ({ nb: v.nb.trim(), en: v.en.trim() });
  saving.value = true;
  await attempt(() => savePage(active.value, { title: clean(f.title), lead: clean(f.lead), body: clean(f.body) }), "Lagret. Endringen vises på nettstedet med en gang, og i søkemotorer etter neste publisering.");
  saving.value = false;
}
</script>

<template>
  <h1 class="cms-title" tabindex="-1">Sidetekster</h1>
  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert"><p>{{ error }}</p></div>
  <template v-else>
    <div class="cms-filter" role="group" aria-label="Side">
      <button v-for="k in KEYS" :key="k.key" type="button" :class="['cms-chip', { 'is-on': active === k.key }]" :aria-pressed="active === k.key" @click="active = k.key">{{ k.label }}</button>
    </div>
    <form v-if="forms[active]" :key="active" class="cms-card" novalidate @submit.prevent="save">
      <h2 class="cms-card__title">{{ KEYS.find((k) => k.key === active)!.label }}</h2>
      <p v-if="KEYS.find((k) => k.key === active)!.hint" class="cms-hint">{{ KEYS.find((k) => k.key === active)!.hint }}</p>
      <I18nInput v-model="forms[active].title" label="Tittel" :maxlength="120" />
      <I18nInput v-model="forms[active].lead" label="Ingress" multiline :rows="2" :maxlength="300" />
      <I18nInput v-model="forms[active].body" label="Brødtekst" multiline :rows="10" :maxlength="8000" hint="Tom linje gir nytt avsnitt." />
      <button class="cms-button" type="submit" :disabled="saving">{{ saving ? "Lagrer …" : "Lagre" }}</button>
    </form>
  </template>
</template>
