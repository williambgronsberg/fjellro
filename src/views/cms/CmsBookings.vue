<script setup lang="ts">
/* All bookings with filters: status, payment, cabin, arrival dates, guest search; cards, not a table. */
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { dayFromIso, effectiveStatus, formatNok, millis } from "../../lib/core.ts";
import { formatDay } from "../../lib/i18n.ts";
import type { ShownStatus } from "../../lib/types.ts";
import { myBookings, myCabins } from "../../cms/api.ts";
import { isUpcoming, osloToday } from "../../cms/dates.ts";
import { STATUS_LABEL } from "../../cms/labels.ts";
import { dateTime } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";

const route = useRoute();
const { data, loading, error, reload } = useLoad(async () => {
  const [bookings, cabins] = await Promise.all([myBookings(), myCabins()]);
  return { bookings, cabins, names: new Map(cabins.map((c) => [c.slug, c.name.nb])) };
});

const today = osloToday();
const STATUSES = ["active", "all", "pending", "upcoming", "confirmed", "expired", "declined", "cancelled"] as const;
type StatusFilter = (typeof STATUSES)[number];
const queryOne = (k: string) => String(Array.isArray(route.query[k]) ? route.query[k]![0] : route.query[k] || "");
const status = ref<StatusFilter>((STATUSES as readonly string[]).includes(queryOne("status")) ? (queryOne("status") as StatusFilter) : "active");
const payment = ref<"" | "paid" | "unpaid">(["paid", "unpaid"].includes(queryOne("payment")) ? (queryOne("payment") as "paid" | "unpaid") : "");
const cabin = ref("");
const from = ref("");
const to = ref("");
const q = ref("");
const sort = ref<"arrival" | "arrival-desc" | "created">("arrival");
const PAGE = 40;
const shownCount = ref(PAGE);

const day = (d: number) => formatDay(d, "nb", { day: "numeric", month: "short", year: "numeric" });
const weekday = (d: number) => formatDay(d, "nb", { weekday: "short" });

const all = computed(() => (data.value?.bookings || []).map((b) => ({ ...b, shown: effectiveStatus(b) as ShownStatus })));
const counts = computed(() => {
  const c = { pending: 0, confirmed: 0, upcoming: 0 };
  for (const b of all.value) {
    if (b.shown === "pending" || b.shown === "confirmed") c[b.shown]++;
    if (isUpcoming(b, today)) c.upcoming++;
  }
  return c;
});
const STATUS_CHIPS = computed<{ key: StatusFilter; label: string }[]>(() => [
  { key: "active", label: "Aktive" },
  { key: "pending", label: `Venter (${counts.value.pending})` },
  { key: "upcoming", label: `Kommende (${counts.value.upcoming})` },
  { key: "confirmed", label: `Bekreftet (${counts.value.confirmed})` },
  { key: "expired", label: "Utløpt" },
  { key: "declined", label: "Avslått" },
  { key: "cancelled", label: "Avlyst" },
  { key: "all", label: "Alle" },
]);
// On phones the secondary filters sit behind a toggle; the badge says how many are set.
const panelOpen = ref(false);
const extraFilters = computed(() => [payment.value, cabin.value, from.value, to.value, sort.value !== "arrival" ? sort.value : ""].filter(Boolean).length);
const rows = computed(() => {
  const fromDay = dayFromIso(from.value);
  const toDay = dayFromIso(to.value);
  const needle = q.value.trim().toLowerCase();
  const list = all.value.filter(
    (b) =>
      (status.value === "all" ||
        (status.value === "active"
          ? b.shown === "pending" || isUpcoming(b, today)
          : status.value === "upcoming"
            ? isUpcoming(b, today)
            : b.shown === status.value)) &&
      (!payment.value || (b.shown === "confirmed" && (payment.value === "paid") === (b.payment === "paid"))) &&
      (!cabin.value || b.cabinId === cabin.value) &&
      (fromDay === null || b.checkIn >= fromDay) &&
      (toDay === null || b.checkIn <= toDay) &&
      (!needle || `${b.name} ${b.email} ${b.phone}`.toLowerCase().includes(needle)),
  );
  if (sort.value === "created") return list.sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
  if (sort.value === "arrival-desc") return list.sort((a, b) => b.checkIn - a.checkIn);
  // Coming stays by arrival, nearest first; past stays after them, newest first.
  const coming = list.filter((b) => b.checkOut >= today).sort((a, b) => a.checkIn - b.checkIn);
  const past = list.filter((b) => b.checkOut < today).sort((a, b) => b.checkIn - a.checkIn);
  return [...coming, ...past];
});
const visible = computed(() => rows.value.slice(0, shownCount.value));
watch([status, payment, cabin, from, to, q, sort], () => (shownCount.value = PAGE));
const filtering = computed(() => status.value !== "active" || !!(payment.value || cabin.value || from.value || to.value || q.value || sort.value !== "arrival"));
function clear() {
  status.value = "active";
  payment.value = "";
  sort.value = "arrival";
  cabin.value = from.value = to.value = q.value = "";
}

/** The shown rows as a spreadsheet file (opens in Excel; cells that start with = + - @ are neutralised). */
function exportCsv() {
  const cell = (v: string | number) => {
    let s = String(v);
    if (/^[\s\u0000-\u001f]*[=+\-@|]/.test(s) || /^[\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const iso = (d: number) => new Date(d * 86400000).toISOString().slice(0, 10);
  const lines = [["Gjest", "E-post", "Telefon", "Hytte", "Ankomst", "Avreise", "Netter", "Gjester", "Pris", "Status", "Betalt"]].concat(
    rows.value.map((b) => [b.name, b.email, b.phone, data.value?.names.get(b.cabinId) || b.cabinId, iso(b.checkIn), iso(b.checkOut), b.nights, b.guests, b.total, STATUS_LABEL[b.shown], b.payment === "paid" ? "ja" : "nei"].map(String)),
  );
  const blob = new Blob(["\ufeff" + lines.map((l) => l.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "bookinger.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
</script>

<template>
  <h1 class="cms-title" tabindex="-1">Bookinger</h1>
  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert">
    <p>{{ error }}</p>
    <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="reload">Prøv igjen</button>
  </div>
  <template v-else-if="data">
    <div role="search">
      <div class="cms-searchrow">
        <div class="cms-field">
          <label for="b-q">Søk etter gjest</label>
          <input id="b-q" v-model="q" type="search" autocomplete="off" placeholder="Navn, e-post eller telefon">
        </div>
        <button class="cms-button cms-button--ghost cms-filter-toggle" type="button" :aria-expanded="panelOpen" aria-controls="b-panel" @click="panelOpen = !panelOpen">
          Filtrer{{ extraFilters ? ` (${extraFilters})` : "" }}
        </button>
      </div>
      <div class="cms-filter cms-filter--scroll" role="group" aria-label="Status">
        <button v-for="c in STATUS_CHIPS" :key="c.key" type="button" :class="['cms-chip', { 'is-on': status === c.key }]" :aria-pressed="status === c.key" @click="status = c.key">{{ c.label }}</button>
      </div>
      <div id="b-panel" :class="['cms-toolbar', 'cms-toolbar--panel', { 'is-open': panelOpen }]">
        <div class="cms-field">
          <label for="b-payment">Betaling</label>
          <select id="b-payment" v-model="payment">
            <option value="">Alle</option>
            <option value="unpaid">Bekreftet, ikke betalt</option>
            <option value="paid">Betalt</option>
          </select>
        </div>
        <div v-if="data.cabins.length > 1" class="cms-field">
          <label for="b-cabin">Hytte</label>
          <select id="b-cabin" v-model="cabin">
            <option value="">Alle hytter</option>
            <option v-for="c in data.cabins" :key="c.slug" :value="c.slug">{{ c.name.nb }}</option>
          </select>
        </div>
        <div class="cms-field">
          <label for="b-from">Ankomst fra</label>
          <input id="b-from" v-model="from" type="date">
        </div>
        <div class="cms-field">
          <label for="b-to">Ankomst til</label>
          <input id="b-to" v-model="to" type="date">
        </div>
        <div class="cms-field">
          <label for="b-sort">Sorter</label>
          <select id="b-sort" v-model="sort">
            <option value="arrival">Nærmeste ankomst</option>
            <option value="arrival-desc">Nyeste ankomst</option>
            <option value="created">Sist innsendt</option>
          </select>
        </div>
      </div>
    </div>
    <p class="cms-count-line" role="status">
      {{ rows.length }} {{ rows.length === 1 ? "booking" : "bookinger" }}{{ filtering ? ` av ${all.length}` : "" }}.
      <button v-if="filtering" class="cms-link-button" type="button" @click="clear">Nullstill filtre</button>
      <button v-if="rows.length" class="cms-link-button" type="button" @click="exportCsv">Last ned som regneark (CSV)</button>
    </p>

    <ul v-if="visible.length" class="cms-bookings">
      <li v-for="b in visible" :key="b.id" class="cms-bcard">
        <div class="cms-bcard__top">
          <span :class="['cms-status', `cms-status--${b.shown}`]">{{ STATUS_LABEL[b.shown] }}</span>
          <span v-if="b.shown === 'confirmed'" :class="['cms-badge', b.payment === 'paid' ? 'cms-badge--ok' : 'cms-badge--warn']">{{ b.payment === "paid" ? "betalt" : "ikke betalt" }}</span>
        </div>
        <div>
          <p class="cms-bcard__name"><RouterLink :to="`/cms/booking/${b.id}`">{{ b.name }}</RouterLink></p>
          <p class="cms-bcard__meta">{{ data.names.get(b.cabinId) || b.cabinId }}</p>
        </div>
        <div>
          <p class="cms-bcard__price">{{ weekday(b.checkIn) }} {{ day(b.checkIn) }} – {{ day(b.checkOut) }}</p>
          <p class="cms-bcard__meta">{{ b.nights }} {{ b.nights === 1 ? "natt" : "netter" }} · {{ b.guests }} {{ b.guests === 1 ? "gjest" : "gjester" }} · {{ formatNok(b.total) }}<template v-if="b.shown === 'pending'"> · mottatt {{ dateTime(millis(b.createdAt)) }}</template></p>
        </div>
      </li>
    </ul>
    <p v-else>{{ filtering ? "Ingen bookinger passer til filtrene." : "Ingen bookinger ennå." }}</p>
    <p v-if="rows.length > visible.length" class="cms-more">
      <button class="cms-button cms-button--ghost" type="button" @click="shownCount += PAGE">Vis {{ Math.min(PAGE, rows.length - visible.length) }} til</button>
    </p>
  </template>
</template>
