<script setup lang="ts">
/* Overview: what needs an answer, who arrives soon, numbers per month, and every cabin (search, filter, sort). */
import { computed, ref, watch } from "vue";
import { DAY_MS, HOLD_MS, effectiveStatus, formatNok, millis } from "../../lib/core.ts";
import { CATEGORIES, REGIONS } from "../../lib/catalog.ts";
import { formatDay } from "../../lib/i18n.ts";
import { myBookings, myCabins, myOutbox } from "../../cms/api.ts";
import { isUpcoming, monthKey, monthLabel, osloToday } from "../../cms/dates.ts";
import { session } from "../../cms/session.ts";
import { dateTime } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";

const { data, loading, error, reload } = useLoad(async () => {
  const [cabins, bookings, outbox] = await Promise.all([myCabins(), myBookings(), myOutbox()]);
  return { cabins, bookings, outbox };
});
const today = osloToday();
const rows = computed(() => (data.value?.bookings || []).map((b) => ({ ...b, shown: effectiveStatus(b) })));
const names = computed(() => new Map((data.value?.cabins || []).map((c) => [c.slug, c.name.nb])));
const firstName = computed(() => session.name.split(" ")[0]);
const day = (d: number) => formatDay(d, "nb", { weekday: "short", day: "numeric", month: "short" });

const waiting = computed(() => rows.value.filter((b) => b.shown === "pending").sort((a, b) => millis(a.createdAt) - millis(b.createdAt)));
const unsent = computed(() => (data.value?.outbox || []).filter((m) => !m.sentAt).length);
const confirmed = computed(() => rows.value.filter((b) => b.shown === "confirmed"));
const upcoming = computed(() => rows.value.filter((b) => isUpcoming(b, today)).length);
const unpaid = computed(() => rows.value.filter((b) => isUpcoming(b, today) && b.payment !== "paid").length);
const arrivals = computed(() => confirmed.value.filter((b) => b.checkIn >= today && b.checkIn < today + 14).sort((a, b) => a.checkIn - b.checkIn));
const deadline = (b: { createdAt: unknown }) => millis(b.createdAt) + HOLD_MS;

/** Nights booked (split over the months they fall in) and confirmed revenue (by arrival month), this month and the next five. */
const months = computed(() => {
  const out = new Map<string, { key: string; nights: number; revenue: number; stays: number }>();
  const start = new Date(today * DAY_MS);
  for (let i = 0; i < 6; i++) {
    const key = monthKey(Math.floor(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1) / DAY_MS));
    out.set(key, { key, nights: 0, revenue: 0, stays: 0 });
  }
  for (const b of confirmed.value) {
    const m = out.get(monthKey(b.checkIn));
    if (m) {
      m.revenue += b.total;
      m.stays++;
    }
    for (let d = b.checkIn; d < b.checkOut; d++) {
      const n = out.get(monthKey(d));
      if (n) n.nights++;
    }
  }
  return [...out.values()];
});

// ----- the cabin list -----
const PAGE = typeof window !== "undefined" && window.matchMedia("(max-width: 39.99rem)").matches ? 8 : 30; // shorter list on phones
const panelOpen = ref(false);
const extraFilters = computed(() => [state.value !== "all", owner.value, region.value, category.value, sort.value !== "name"].filter(Boolean).length);
const q = ref("");
const state = ref<"all" | "published" | "draft">("all");
const owner = ref("");
const region = ref("");
const category = ref("");
const sort = ref<"name" | "status" | "owner" | "price">("name");
const shownCount = ref(PAGE);
const owners = computed(() => [...new Set((data.value?.cabins || []).map((c) => c.ownerEmail).filter(Boolean))].sort());
const filtered = computed(() => {
  const needle = q.value.trim().toLowerCase();
  const list = (data.value?.cabins || []).filter(
    (c) =>
      (state.value === "all" || (state.value === "published") === c.published) &&
      (!owner.value || c.ownerEmail === owner.value) &&
      (!region.value || c.region === region.value) &&
      (!category.value || c.category === category.value) &&
      (!needle || `${c.name.nb} ${c.name.en} ${c.slug} ${c.location.nb} ${c.ownerEmail}`.toLowerCase().includes(needle)),
  );
  const by = {
    name: (a: (typeof list)[0], b: (typeof list)[0]) => a.name.nb.localeCompare(b.name.nb, "nb"),
    status: (a: (typeof list)[0], b: (typeof list)[0]) => Number(a.published) - Number(b.published) || a.name.nb.localeCompare(b.name.nb, "nb"),
    owner: (a: (typeof list)[0], b: (typeof list)[0]) => a.ownerEmail.localeCompare(b.ownerEmail) || a.name.nb.localeCompare(b.name.nb, "nb"),
    price: (a: (typeof list)[0], b: (typeof list)[0]) => (b.priceNight ?? -1) - (a.priceNight ?? -1),
  }[sort.value];
  return [...list].sort(by);
});
const visible = computed(() => filtered.value.slice(0, shownCount.value));
watch([q, state, owner, region, category, sort], () => (shownCount.value = PAGE));
const filtering = computed(() => !!(q.value || owner.value || region.value || category.value || state.value !== "all" || sort.value !== "name"));
function clear() {
  q.value = "";
  state.value = "all";
  sort.value = "name";
  owner.value = region.value = category.value = "";
}
</script>

<template>
  <h1 class="cms-title" tabindex="-1">Hei{{ firstName ? `, ${firstName}` : "" }}</h1>
  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert">
    <p>{{ error }}</p>
    <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="reload">Prøv igjen</button>
  </div>
  <template v-else-if="data">
    <div class="cms-stats">
      <RouterLink class="cms-stat" to="/cms/bookinger?status=pending"><strong>{{ waiting.length }}</strong> venter på svar</RouterLink>
      <RouterLink class="cms-stat" to="/cms/utboks"><strong>{{ unsent }}</strong> e-poster ikke sendt</RouterLink>
      <RouterLink class="cms-stat" to="/cms/bookinger?status=upcoming"><strong>{{ upcoming }}</strong> bekreftede kommende opphold</RouterLink>
      <RouterLink class="cms-stat" to="/cms/bookinger?status=upcoming&payment=unpaid"><strong>{{ unpaid }}</strong> ikke betalt ennå</RouterLink>
    </div>

    <section v-if="waiting.length" class="cms-card">
      <h2 class="cms-card__title">Venter på svar</h2>
      <p class="cms-hint">Mest hastende først. Uten svar frigis datoene automatisk når fristen går ut.</p>
      <ul class="cms-list">
        <li v-for="b in waiting" :key="b.id">
          <RouterLink :to="`/cms/booking/${b.id}`">{{ b.name }} · {{ names.get(b.cabinId) || b.cabinId }}</RouterLink>
          <span class="muted">{{ day(b.checkIn) }}, {{ b.nights }} {{ b.nights === 1 ? "natt" : "netter" }} · svar innen {{ dateTime(deadline(b)) }}</span>
        </li>
      </ul>
    </section>

    <section class="cms-card">
      <h2 class="cms-card__title">Ankomster neste 14 dager</h2>
      <ul v-if="arrivals.length" class="cms-list">
        <li v-for="b in arrivals" :key="b.id">
          <strong>{{ day(b.checkIn) }}</strong>
          <RouterLink :to="`/cms/booking/${b.id}`">{{ b.name }} · {{ names.get(b.cabinId) || b.cabinId }}</RouterLink>
          <span class="muted">{{ b.guests }} {{ b.guests === 1 ? "gjest" : "gjester" }}, {{ b.nights }} {{ b.nights === 1 ? "natt" : "netter" }}</span>
          <span v-if="b.payment === 'paid'" class="cms-badge cms-badge--ok">betalt</span>
          <span v-else class="cms-badge cms-badge--warn">ikke betalt</span>
        </li>
      </ul>
      <p v-else>Ingen bekreftede ankomster de neste to ukene.</p>
    </section>

    <section class="cms-card">
      <h2 class="cms-card__title">Per måned</h2>
      <p class="cms-hint">Bekreftede bookinger. Netter telles i måneden de faller i; inntekt i ankomstmåneden.</p>
      <ul class="cms-months">
        <li v-for="m in months" :key="m.key">
          <strong>{{ monthLabel(m.key) }}</strong>
          {{ m.nights }} {{ m.nights === 1 ? "natt" : "netter" }} booket<br>
          {{ formatNok(m.revenue) }} bekreftet inntekt<span class="muted"> ({{ m.stays }} opphold)</span>
        </li>
      </ul>
    </section>

    <section class="cms-card" aria-labelledby="cabins-title">
      <h2 id="cabins-title" class="cms-card__title">{{ session.isAdmin ? "Alle hytter" : "Dine hytter" }} ({{ data.cabins.length }})</h2>
      <template v-if="data.cabins.length">
        <div role="search">
        <div class="cms-searchrow">
          <div class="cms-field">
            <label for="f-q">Søk i hytter</label>
            <input id="f-q" v-model="q" type="search" autocomplete="off" placeholder="Navn, sted, adresse eller eier">
          </div>
          <button class="cms-button cms-button--ghost cms-filter-toggle" type="button" :aria-expanded="panelOpen" aria-controls="f-panel" @click="panelOpen = !panelOpen">
            Filtrer{{ extraFilters ? ` (${extraFilters})` : "" }}
          </button>
        </div>
        <div id="f-panel" :class="['cms-toolbar', 'cms-toolbar--panel', { 'is-open': panelOpen }]">
          <div class="cms-field">
            <label for="f-state">Vis</label>
            <select id="f-state" v-model="state">
              <option value="all">Alle</option>
              <option value="published">Publiserte</option>
              <option value="draft">Ikke publiserte</option>
            </select>
          </div>
          <div v-if="session.isAdmin" class="cms-field">
            <label for="f-owner">Eier</label>
            <select id="f-owner" v-model="owner">
              <option value="">Alle eiere</option>
              <option v-for="o in owners" :key="o" :value="o">{{ o }}</option>
            </select>
          </div>
          <div class="cms-field">
            <label for="f-region">Område</label>
            <select id="f-region" v-model="region">
              <option value="">Alle områder</option>
              <option v-for="r in REGIONS" :key="r.key" :value="r.key">{{ r.name.nb }}</option>
            </select>
          </div>
          <div class="cms-field">
            <label for="f-category">Kategori</label>
            <select id="f-category" v-model="category">
              <option value="">Alle kategorier</option>
              <option v-for="c in CATEGORIES" :key="c.key" :value="c.key">{{ c.name.nb }}</option>
            </select>
          </div>
          <div class="cms-field">
            <label for="f-sort">Sorter etter</label>
            <select id="f-sort" v-model="sort">
              <option value="name">Navn</option>
              <option value="status">Ikke publiserte først</option>
              <option v-if="session.isAdmin" value="owner">Eier</option>
              <option value="price">Pris, høyest først</option>
            </select>
          </div>
        </div>
        </div>
        <p class="cms-count-line" role="status">
          Viser {{ visible.length }} av {{ filtered.length }}{{ filtering ? ` (${data.cabins.length} totalt)` : "" }}.
          <button v-if="filtering" class="cms-link-button" type="button" @click="clear">Nullstill filtre</button>
        </p>
        <ul v-if="visible.length" class="cms-cabins">
          <li v-for="c in visible" :key="c.slug">
            <span class="cms-cabins__main">
              <RouterLink :to="`/cms/hytte/${c.slug}`">{{ c.name.nb }}</RouterLink>
              <span v-if="session.isAdmin" class="cms-cabins__sub">{{ c.ownerEmail || "ingen eier" }}</span>
            </span>
            <span :class="['cms-badge', { 'cms-badge--ok': c.published }]">{{ c.published ? "publisert" : "ikke publisert" }}</span>
          </li>
        </ul>
        <p v-else>Ingen hytter passer til søket.</p>
        <p v-if="filtered.length > visible.length" class="cms-more">
          <button class="cms-button cms-button--ghost" type="button" @click="shownCount += PAGE">Vis {{ Math.min(PAGE, filtered.length - visible.length) }} til</button>
        </p>
      </template>
      <p v-else>{{ session.isAdmin ? "Ingen hytter ennå." : "Du har ingen hytter ennå. Administratoren oppretter hytta og gir den til deg." }}</p>
      <p v-if="session.isAdmin"><RouterLink class="cms-button" to="/cms/ny-hytte">Ny hytte</RouterLink></p>
    </section>
  </template>
</template>
