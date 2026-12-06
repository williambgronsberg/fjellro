<script setup lang="ts">
/* The guest's booking: /bestilling/<id>. The id is the private key; no personal data is shown. */
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { effectiveStatus, formatNok } from "../../lib/core.ts";
import { useAsyncData, loadBookingStatus } from "../../lib/data.ts";
import { db } from "../../lib/firebase.ts";
import { doc, getDoc } from "firebase/firestore/lite";
import { formatDay, pick, routeName } from "../../lib/i18n.ts";
import type { Cabin } from "../../lib/types.ts";
import LoadState from "../../components/LoadState.vue";
import ProseText from "../../components/ProseText.vue";

const route = useRoute();
const id = String(route.params.id || "");
const { lang, t } = useLang();
const s = computed(() => t.value.status);

// Client only: never prerendered, and the key is never stored in the page state.
const { data, pending, error, reload } = useAsyncData("booking-status", async () => {
  const status = await loadBookingStatus(id);
  if (!status) return { status: null, cabin: null };
  const c = await getDoc(doc(db, "cabins", status.cabinId)).catch(() => null);
  return { status, cabin: c?.exists() ? (c.data() as Cabin) : null };
});

const status = computed(() => data.value?.status);
// While pending, the status doc's updatedAt is the request time.
const shown = computed(() => (status.value ? effectiveStatus({ status: status.value.status, createdAt: status.value.updatedAt }) : null));
const fmt = (d: number) => formatDay(d, lang.value, { weekday: "short", day: "numeric", month: "long", year: "numeric" });
const payment = computed(() => {
  const c = data.value?.cabin;
  return c && shown.value === "confirmed" ? pick({ nb: c.terms?.nb?.payment, en: c.terms?.en?.payment }, lang.value) : null;
});
const copyNote = ref("");
async function copy() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    copyNote.value = s.value.copied;
  } catch {
    copyNote.value = window.location.href;
  }
}

useHead({ title: () => `${s.value.title} – Fjellro`, meta: [{ name: "referrer", content: "no-referrer" }] });
</script>

<template>
  <section class="section page-intro">
    <div class="section__inner section__inner--narrow">
      <h1 class="page-title">{{ s.title }}</h1>
      <template v-if="status && shown">
        <p :class="['status-chip', `status-chip--${shown}`]">{{ s.labels[shown] }}</p>
        <p class="page-lead">{{ s.explain[shown] }}</p>
        <p v-if="status.payment === 'paid'">{{ s.paid }}</p>
        <dl class="summary-list">
          <div v-if="data?.cabin">
            <dt>{{ s.cabin }}</dt>
            <dd><RouterLink :to="{ name: routeName('cabin', lang), params: { slug: status.cabinId } }">{{ pick(data.cabin.name, lang).text }}</RouterLink></dd>
          </div>
          <div><dt>{{ s.stay }}</dt><dd>{{ fmt(status.checkIn) }} – {{ fmt(status.checkOut) }}</dd></div>
          <div><dt>{{ s.guests }}</dt><dd>{{ status.guests }}</dd></div>
          <div><dt>{{ s.total }}</dt><dd>{{ formatNok(status.total, lang) }}</dd></div>
        </dl>
        <section v-if="payment?.text" class="terms">
          <h2 class="subhead">{{ s.payment }}</h2>
          <div :lang="payment.lang !== lang ? payment.lang : undefined"><ProseText :text="payment.text" /></div>
        </section>
        <div class="notice notice--info">
          <p>{{ s.keepLink }}</p>
          <p>
            <button type="button" class="button button--ghost button--small" @click="copy">{{ s.copy }}</button>
            <span class="muted" role="status"> {{ copyNote }}</span>
          </p>
        </div>
      </template>
      <p v-else-if="data" class="page-lead">{{ s.notFound }}</p>
      <LoadState v-else :pending="pending" :error="error" @retry="reload" />
    </div>
  </section>
</template>
