<script setup lang="ts">
/* A category on the front page: a representative cabin's photo under a dark gradient, linking to the filtered list. */
import { computed } from "vue";
import { useLang } from "../composables/useLang.ts";
import { useCover } from "../composables/useCover.ts";
import { toQuery } from "../lib/browse.ts";
import type { Category } from "../lib/catalog.ts";
import { photoSrc, type CabinSummary } from "../lib/data.ts";
import { pick, routeName } from "../lib/i18n.ts";

const props = defineProps<{ category: Category; count: number; cabin?: CabinSummary; large?: boolean }>();
const { lang, t } = useLang();
const { bind, cover } = useCover(() => props.cabin?.slug || "");
const name = computed(() => pick(props.category.name, lang.value));
const blurb = computed(() => pick(props.category.blurb, lang.value));
const to = computed(() => ({ name: routeName("cabins", lang.value), query: toQuery({ category: props.category.key }, lang.value) }));
const other = (l: string) => (l !== lang.value ? l : undefined);
</script>

<template>
  <li :class="['tile', `cat--${category.key}`, { 'tile--large': large }]">
    <RouterLink class="tile__link" :to="to">
      <span :ref="bind" class="tile__media" aria-hidden="true">
        <img v-if="cover" class="tile__img" :src="photoSrc(cover.mime, cover.thumb)" alt="" :width="cover.width" :height="cover.height" decoding="async">
      </span>
      <span class="tile__text">
        <span class="tile__count">{{ t.home.inCategory(count) }}</span>
        <span class="tile__name" :lang="other(name.lang)">{{ name.text }}</span>
        <span class="tile__blurb" :lang="other(blurb.lang)">{{ blurb.text }}</span>
      </span>
    </RouterLink>
  </li>
</template>
