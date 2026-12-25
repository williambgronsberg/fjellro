<script setup lang="ts">
/*
 * Front page: the areas with the most cabins, and the rest behind one
 * button. Every link is in the HTML from the start (hidden, not left out),
 * so search engines still find all the areas.
 */
import { computed, nextTick, ref } from "vue";
import { useLang } from "../composables/useLang.ts";
import { REGIONS } from "../lib/catalog.ts";
import { toQuery } from "../lib/browse.ts";
import { pick, routeName } from "../lib/i18n.ts";

const TOP = 6;
const props = defineProps<{ counts: Map<string, number> }>();
const { lang, t } = useLang();
const all = ref(false);
const list = ref<HTMLElement | null>(null);
const items = computed(() =>
  REGIONS.map((r) => ({
    key: r.key,
    name: pick(r.name, lang.value),
    count: props.counts.get(r.key) || 0,
    to: { name: routeName("cabins", lang.value), query: toQuery({ region: r.key as never }, lang.value) },
  }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count),
);
async function showAll() {
  all.value = true;
  await nextTick();
  list.value?.querySelectorAll<HTMLElement>("a")[TOP]?.focus(); // the button is gone: go on from the first new one
}
</script>

<template>
  <div class="regions">
    <ul ref="list" class="regions__list">
      <li v-for="(i, n) in items" :key="i.key" :hidden="!all && n >= TOP">
        <RouterLink :to="i.to">
          <span class="regions__name" :lang="i.name.lang !== lang ? i.name.lang : undefined">{{ i.name.text }}</span>
          <span class="regions__count">{{ t.browse.count(i.count) }}</span>
        </RouterLink>
      </li>
    </ul>
    <p v-if="!all && items.length > TOP" class="section__more section__more--centre">
      <button type="button" class="button button--ghost" @click="showAll">{{ t.home.regionsAll(items.length) }}</button>
    </p>
  </div>
</template>
