<script setup lang="ts">
import { computed, ref } from "vue";
import { effectiveStatus, formatNok } from "../../lib/core.ts";
import { formatDay } from "../../lib/i18n.ts";
import type { ShownStatus } from "../../lib/types.ts";
import { myBookings, myCabins } from "../../cms/api.ts";
import { useLoad } from "../../cms/useLoad.ts";
import { STATUS_LABEL } from "../../cms/labels.ts";

const { data, loading, error, reload } = useLoad(async () => {
  const [bookings, cabins] = await Promise.all([myBookings(), myCabins()]);
  return { bookings, names: new Map(cabins.map((c) => [c.slug, c.name.nb])) };
});
const filter = ref<"active" | "all">("active");
const rows = computed(() =>
  (data.value?.bookings || [])
    .map((b) => ({ ...b, shown: effectiveStatus(b) as ShownStatus }))
    .filter((b) => filter.value === "all" || b.shown === "pending" || (b.shown === "confirmed" && b.checkOut >= Math.floor(Date.now() / 86400000))),
);
const day = (d: number) => formatDay(d, "nb", { day: "numeric", month: "short", year: "numeric" });
</script>

<template>
  <h1 class="cms-title" tabindex="-1">Bookinger</h1>
  <div class="cms-filter" role="group" aria-label="Vis">
    <button type="button" :class="['cms-chip', { 'is-on': filter === 'active' }]" :aria-pressed="filter === 'active'" @click="filter = 'active'">Aktive</button>
    <button type="button" :class="['cms-chip', { 'is-on': filter === 'all' }]" :aria-pressed="filter === 'all'" @click="filter = 'all'">Alle</button>
  </div>
  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert">
    <p>{{ error }}</p>
    <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="reload">Prøv igjen</button>
  </div>
  <template v-else-if="data">
    <div v-if="rows.length" class="cms-table-wrap">
      <table class="cms-table">
        <caption class="visually-hidden">Bookinger, nyeste først</caption>
        <thead>
          <tr><th scope="col">Gjest</th><th scope="col">Hytte</th><th scope="col">Opphold</th><th scope="col">Pris</th><th scope="col">Status</th></tr>
        </thead>
        <tbody>
          <tr v-for="b in rows" :key="b.id">
            <th scope="row"><RouterLink :to="`/cms/booking/${b.id}`">{{ b.name }}</RouterLink></th>
            <td>{{ data.names.get(b.cabinId) || b.cabinId }}</td>
            <td>{{ day(b.checkIn) }} – {{ day(b.checkOut) }} <span class="muted">({{ b.nights }} n.)</span></td>
            <td>{{ formatNok(b.total) }}</td>
            <td>
              <span :class="['cms-status', `cms-status--${b.shown}`]">{{ STATUS_LABEL[b.shown] }}</span>
              <span v-if="b.payment === 'paid'" class="cms-badge cms-badge--ok">betalt</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else>{{ filter === "active" ? "Ingen aktive bookinger." : "Ingen bookinger ennå." }}</p>
  </template>
</template>
