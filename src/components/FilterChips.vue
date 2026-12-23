<script setup lang="ts">
/* The filters that are on, as chips that remove themselves. Pure: emits the patch that clears one. */
import { computed } from "vue";
import { useLang } from "../composables/useLang.ts";
import { categoryOf, regionOf } from "../lib/catalog.ts";
import { dayFromIso, formatNok } from "../lib/core.ts";
import { formatStayDay, formatStayRange } from "../lib/availability-search.ts";
import type { Filters } from "../lib/browse.ts";
import { pick } from "../lib/i18n.ts";

const props = defineProps<{ filters: Filters }>();
const emit = defineEmits<{ change: [patch: Partial<Filters>]; reset: [] }>();
const { lang, t } = useLang();
const f = computed(() => t.value.browse.filters);

const dayLabel = (iso: string) => { const d = dayFromIso(iso); return d === null ? iso : formatStayDay(d, lang.value); };

interface Chip { key: string; label: string; patch: Partial<Filters>; cat?: string }
const chips = computed<Chip[]>(() => {
  const x = props.filters;
  const out: Chip[] = [];
  if (x.arrival || x.departure) {
    const range = formatStayRange(x.arrival, x.departure, lang.value);
    out.push({ key: "dates", label: range || dayLabel(x.arrival || x.departure), patch: { arrival: "", departure: "" } });
  }
  const cat = categoryOf(x.category);
  if (cat) out.push({ key: "category", label: pick(cat.name, lang.value).text, patch: { category: "" }, cat: cat.key });
  const region = regionOf(x.region);
  if (region) out.push({ key: "region", label: pick(region.name, lang.value).text, patch: { region: "" } });
  if (x.guests) out.push({ key: "guests", label: f.value.chipGuests(x.guests), patch: { guests: 0 } });
  if (x.bedrooms) out.push({ key: "bedrooms", label: f.value.chipBedrooms(x.bedrooms), patch: { bedrooms: 0 } });
  if (x.maxPrice) out.push({ key: "price", label: f.value.chipPrice(formatNok(x.maxPrice, lang.value)), patch: { maxPrice: 0 } });
  if (x.q.trim()) out.push({ key: "q", label: f.value.chipSearch(x.q.trim()), patch: { q: "" } });
  return out;
});
</script>

<template>
  <ul v-if="chips.length" class="filter-chips" :aria-label="f.active">
    <li v-for="c in chips" :key="c.key">
      <button type="button" :class="['filter-chip', c.cat && `cat--${c.cat}`]" :aria-label="f.remove(c.label)" @click="emit('change', c.patch)">
        <i v-if="c.cat" class="swatch" aria-hidden="true" />{{ c.label }}<span class="filter-chip__x" aria-hidden="true">×</span>
      </button>
    </li>
    <li v-if="chips.length > 1"><button type="button" class="link-button" @click="emit('reset')">{{ f.reset }}</button></li>
  </ul>
</template>
