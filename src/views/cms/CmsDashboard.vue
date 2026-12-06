<script setup lang="ts">
import { computed } from "vue";
import { effectiveStatus } from "../../lib/core.ts";
import { myBookings, myCabins, myOutbox } from "../../cms/api.ts";
import { session } from "../../cms/session.ts";
import { useLoad } from "../../cms/useLoad.ts";

const { data, loading, error, reload } = useLoad(async () => {
  const [cabins, bookings, outbox] = await Promise.all([myCabins(), myBookings(), myOutbox()]);
  return { cabins, bookings, outbox };
});
const waiting = computed(() => (data.value?.bookings || []).filter((b) => effectiveStatus(b) === "pending"));
const unsent = computed(() => (data.value?.outbox || []).filter((m) => !m.sentAt).length);
const names = computed(() => new Map((data.value?.cabins || []).map((c) => [c.slug, c.name.nb])));
const firstName = computed(() => session.name.split(" ")[0]);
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
      <RouterLink class="cms-stat" to="/cms/bookinger"><strong>{{ waiting.length }}</strong> venter på svar</RouterLink>
      <RouterLink class="cms-stat" to="/cms/utboks"><strong>{{ unsent }}</strong> e-poster ikke sendt</RouterLink>
    </div>

    <section v-if="waiting.length" class="cms-card">
      <h2 class="cms-card__title">Svar innen 72 timer</h2>
      <ul class="cms-list">
        <li v-for="b in waiting" :key="b.id">
          <RouterLink :to="`/cms/booking/${b.id}`">{{ b.name }} · {{ names.get(b.cabinId) || b.cabinId }}</RouterLink>
          <span class="muted"> · {{ b.nights }} netter</span>
        </li>
      </ul>
    </section>

    <section class="cms-card">
      <h2 class="cms-card__title">{{ session.isAdmin ? "Alle hytter" : "Dine hytter" }}</h2>
      <ul v-if="data.cabins.length" class="cms-cabins">
        <li v-for="c in data.cabins" :key="c.slug">
          <RouterLink :to="`/cms/hytte/${c.slug}`">{{ c.name.nb }}</RouterLink>
          <span :class="['cms-badge', { 'cms-badge--ok': c.published }]">{{ c.published ? "publisert" : "ikke publisert" }}</span>
          <span v-if="session.isAdmin" class="muted">{{ c.ownerEmail }}</span>
        </li>
      </ul>
      <p v-else>{{ session.isAdmin ? "Ingen hytter ennå." : "Du har ingen hytter ennå. Administratoren oppretter hytta og gir den til deg." }}</p>
      <p v-if="session.isAdmin"><RouterLink class="cms-button" to="/cms/ny-hytte">Ny hytte</RouterLink></p>
    </section>
  </template>
</template>
