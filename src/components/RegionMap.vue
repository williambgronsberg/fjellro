<script setup lang="ts">
/*
 * Front page: the fifteen areas as glowing points on Norway, sized by how
 * many cabins they hold, beside a list that links to the filtered cabins page.
 * The map is a pointer shortcut for that list (same links), so it is hidden from
 * assistive tech and its links stay out of the tab order: no focusable
 * element sits inside aria-hidden, and keyboard users get each area once.
 */
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { useLang } from "../composables/useLang.ts";
import { REGIONS } from "../lib/catalog.ts";
import { toQuery } from "../lib/browse.ts";
import { pick, routeName } from "../lib/i18n.ts";
import { NORWAY_WIDTH, project } from "../lib/norway-map.ts";
import NorwayMap from "./NorwayMap.vue";

const props = defineProps<{ counts: Map<string, number> }>();
const { lang, t } = useLang();
const router = useRouter();
const active = ref<string | null>(null);
const unit = NORWAY_WIDTH / 100;

const to = (key: string) => ({ name: routeName("cabins", lang.value), query: toQuery({ region: key as never }, lang.value) });
const items = computed(() =>
  REGIONS.map((r) => {
    const { x, y } = project(r.lat, r.lng);
    const count = props.counts.get(r.key) || 0;
    const location = to(r.key);
    return { key: r.key, name: pick(r.name, lang.value), blurb: pick(r.blurb, lang.value), x, y, count, location, href: router.resolve(location).href, r: unit * (1.1 + Math.min(count, 14) * 0.11) };
  }),
);
const current = computed(() => items.value.find((i) => i.key === active.value));
const go = (e: MouseEvent, location: ReturnType<typeof to>) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  router.push(location);
};
</script>

<template>
  <div class="region-map">
    <div class="region-map__map">
      <NorwayMap decorative>
        <a
          v-for="i in items"
          :key="i.key"
          :href="i.href"
          tabindex="-1"
          :class="['region-dot', { 'is-active': i.key === active }]"
          :aria-label="`${i.name.text}, ${t.browse.count(i.count)}`"
          @click="go($event, i.location)"
          @mouseenter="active = i.key"
          @mouseleave="active = null"
          @focus="active = i.key"
          @blur="active = null"
        >
          <circle class="region-dot__hit" :cx="i.x" :cy="i.y" :r="unit * 6.5" />
          <circle class="region-dot__halo" :cx="i.x" :cy="i.y" :r="i.r * 2.2" />
          <circle class="region-dot__core" :cx="i.x" :cy="i.y" :r="i.r" />
        </a>
        <text
          v-if="current"
          class="region-label"
          :x="current.x + (current.x > 55 * unit ? -1 : 1) * (current.r * 2.4)"
          :y="current.y"
          :text-anchor="current.x > 55 * unit ? 'end' : 'start'"
          :font-size="unit * 3.8"
          dominant-baseline="central"
          aria-hidden="true"
        >{{ current.name.text }}</text>
      </NorwayMap>
    </div>
    <div class="region-map__list">
      <h3 class="region-map__title">{{ t.home.regionsList }}</h3>
      <ul>
        <li v-for="i in items" :key="i.key" :class="{ 'is-active': i.key === active }" @mouseenter="active = i.key" @mouseleave="active = null">
          <RouterLink :to="i.location" :lang="i.name.lang !== lang ? i.name.lang : undefined" @focus="active = i.key" @blur="active = null">
            <span class="region-map__name">{{ i.name.text }}</span>
            <span class="region-map__blurb">{{ i.blurb.text }}</span>
            <span class="region-map__count">{{ i.count }}</span>
          </RouterLink>
        </li>
      </ul>
    </div>
  </div>
</template>
