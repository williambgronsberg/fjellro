import { computed } from "vue";
import { useRoute } from "vue-router";
import { site, strings } from "../lib/i18n.ts";
import type { Lang } from "../lib/types.ts";

/** Language of the current route, with its strings. */
export function useLang() {
  const route = useRoute();
  const lang = computed<Lang>(() => (route.meta.lang === "en" ? "en" : "nb"));
  const t = computed(() => strings[lang.value]);
  const s = computed(() => site[lang.value]);
  return { lang, t, s };
}
