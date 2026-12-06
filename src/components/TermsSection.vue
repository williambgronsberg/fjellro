<script setup lang="ts">
/* The cabin owner's own terms (William's decision: owners own their terms). */
import { computed } from "vue";
import { strings } from "../lib/i18n.ts";
import type { Lang, Terms } from "../lib/types.ts";
import ProseText from "./ProseText.vue";

const props = defineProps<{ terms: Terms | undefined; lang: Lang }>();
const t = computed(() => strings[props.lang]);
const keys = ["cancellation", "deposit", "payment", "houseRules"] as const;
/** The page's language if the owner wrote any terms in it, else Norwegian. */
const shown = computed(() => {
  const tr = props.terms;
  if (!tr) return { lang: props.lang, text: null };
  const own = tr[props.lang];
  if (own && keys.some((k) => own[k])) return { lang: props.lang, text: own };
  return { lang: "nb" as Lang, text: tr.nb };
});
const parts = computed(() => keys.filter((k) => shown.value.text?.[k]));
</script>

<template>
  <section id="vilkar" class="terms" aria-labelledby="terms-title">
    <h2 id="terms-title" class="subhead">{{ t.form.termsTitle }}</h2>
    <p class="muted">{{ t.form.termsIntro }}</p>
    <dl v-if="parts.length" class="terms__list" :lang="shown.lang !== lang ? shown.lang : undefined">
      <template v-for="k in parts" :key="k">
        <dt>{{ t.terms[k] }}</dt>
        <dd><ProseText :text="shown.text?.[k]" /></dd>
      </template>
    </dl>
    <p v-else>{{ t.form.noTerms }}</p>
  </section>
</template>
