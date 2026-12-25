<script setup lang="ts">
/*
 * The guest's booking: /bestilling/#<key> (nb) and /en/booking/#<key> (en).
 * The key is the secret and lives in the URL fragment, so this page is an
 * ordinary prerendered shell (never a 404) and the key never reaches a
 * server, a log or a Referer header. Everything below the shell is loaded in
 * the browser after mount. No personal data is shown.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { HOLD_MS, dayFromIso, effectiveStatus, formatNok, isoFromDay, millis, quote, todayOslo } from "../../lib/core.ts";
import { loadBookingStatus } from "../../lib/data.ts";
import { statusKeyFromHash } from "../../lib/bookings.ts";
import { buildIcs, downloadIcs, icsFileName } from "../../lib/ics.ts";
import { canRead, db } from "../../lib/firebase.ts";
import { doc, getDoc } from "firebase/firestore/lite";
import { DATE_PARAMS } from "../../lib/browse.ts";
import { formatDay, pick, routeName } from "../../lib/i18n.ts";
import type { BookingStatusDoc, Cabin } from "../../lib/types.ts";
import PayCard from "../../components/PayCard.vue";
import NoticeBox from "../../components/NoticeBox.vue";
import ProseText from "../../components/ProseText.vue";

const route = useRoute();
const { lang, s: site, t } = useLang();
const s = computed(() => t.value.status);

type Phase = "loading" | "missing" | "error" | "ready";
// "loading" is also what the prerendered HTML shows: the key is only known in the browser.
const phase = ref<Phase>("loading");
const status = ref<BookingStatusDoc | null>(null);
const cabin = ref<Cabin | null>(null);
const now = ref(0);

async function load() {
  const key = statusKeyFromHash(route.hash);
  if (!key) {
    phase.value = "missing";
    return;
  }
  if (!canRead) {
    phase.value = "error";
    return;
  }
  try {
    const found = await loadBookingStatus(key);
    if (!found) {
      phase.value = "missing";
      return;
    }
    const c = await getDoc(doc(db, "cabins", found.cabinId)).catch(() => null);
    status.value = found;
    cabin.value = c?.exists() ? (c.data() as Cabin) : null;
    now.value = Date.now();
    phase.value = "ready";
  } catch (err) {
    console.error(err);
    // Keep showing what we have if only a refresh failed.
    if (phase.value !== "ready") phase.value = "error";
  }
}

// Coming back to the tab (or the phone) refreshes the status, at most every 30 s.
let lastLoad = 0;
function onVisible() {
  if (document.visibilityState === "visible" && phase.value === "ready" && Date.now() - lastLoad > 30000) {
    lastLoad = Date.now();
    void load();
  }
}
onMounted(() => {
  lastLoad = Date.now();
  void load();
  document.addEventListener("visibilitychange", onVisible);
});
onBeforeUnmount(() => document.removeEventListener("visibilitychange", onVisible));
watch(
  () => route.hash,
  () => {
    phase.value = "loading";
    void load();
  },
);

const shown = computed(() => (status.value ? effectiveStatus({ status: status.value.status, createdAt: status.value.createdAt }, now.value) : null));
const paid = computed(() => status.value?.payment === "paid");
const cabinName = computed(() => (cabin.value ? pick(cabin.value.name, lang.value).text : status.value?.cabinId || ""));

const dateFmt = (d: number) => formatDay(d, lang.value, { weekday: "short", day: "numeric", month: "long", year: "numeric" });
const nights = computed(() => (status.value ? status.value.checkOut - status.value.checkIn : 0));

// The hold runs 72 h from the request; shown in Norwegian time, wherever the guest is.
const deadline = computed(() => {
  if (!status.value || (shown.value !== "pending" && shown.value !== "expired")) return null;
  const at = millis(status.value.createdAt) + HOLD_MS;
  const parts = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(t.value.locale, { ...o, timeZone: "Europe/Oslo" }).format(at);
  return {
    label: shown.value === "pending" ? s.value.deadline.pending : s.value.deadline.expired,
    text: s.value.deadlineValue(parts({ weekday: "long", day: "numeric", month: "long", year: "numeric" }), parts({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })),
  };
});

// Price lines, only when the cabin's current prices reproduce the total the
// guest was shown; otherwise just the total, labelled as the price at booking.
const breakdown = computed(() => {
  if (!status.value || !cabin.value) return null;
  const q = quote(cabin.value, status.value.checkIn, status.value.checkOut);
  return q && q.total === status.value.total ? q : null;
});

const next = computed(() => {
  if (!shown.value) return [];
  if (shown.value === "confirmed") return paid.value ? s.value.next.confirmedPaid : pay.value ? s.value.next.confirmedPay : s.value.next.confirmed;
  return s.value.next[shown.value];
});
const lead = computed(() => (shown.value === "confirmed" && paid.value ? s.value.explain.confirmedPaid : shown.value ? s.value.explain[shown.value] : ""));

const pay = computed(() => (shown.value === "confirmed" && !paid.value ? (status.value?.pay ?? null) : null));

// The owner's payment terms only while there is something left to pay.
const payment = computed(() => {
  const c = cabin.value;
  if (!c || shown.value !== "confirmed" || paid.value) return null;
  const p = pick({ nb: c.terms?.nb?.payment, en: c.terms?.en?.payment }, lang.value);
  return p.text.trim() ? p : null;
});

// Links back into the site, carrying the same dates when they are still ahead.
const searchQuery = computed(() => {
  const st = status.value;
  if (!st || st.checkIn < todayOslo()) return {};
  const names = DATE_PARAMS[lang.value];
  return { [names.arrival]: isoFromDay(st.checkIn), [names.departure]: isoFromDay(st.checkOut), [names.guests]: String(st.guests) };
});
const findOtherTo = computed(() => ({ name: routeName("cabins", lang.value), query: searchQuery.value }));
const cabinTo = computed(() => ({ name: routeName("cabin", lang.value), params: { slug: status.value?.cabinId || "" }, query: searchQuery.value }));
const retryStay = computed(() => shown.value === "expired");
const showNextCta = computed(() => shown.value === "declined" || shown.value === "cancelled" || shown.value === "expired");

function addToCalendar() {
  const st = status.value;
  if (!st || dayFromIso(isoFromDay(st.checkIn)) === null) return;
  const ics = buildIcs({
    uid: st.bookingId,
    summary: s.value.icsSummary(cabinName.value),
    description: s.value.icsDescription(st.guests),
    location: cabin.value ? pick(cabin.value.location, lang.value).text : undefined,
    checkIn: st.checkIn,
    checkOut: st.checkOut,
  });
  downloadIcs(icsFileName(cabinName.value), ics);
}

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
    <div class="section__inner section__inner--narrow booking-status">
      <h1 class="page-title">{{ s.title }}</h1>

      <template v-if="phase === 'ready' && status && shown">
        <p :class="['status-chip', `status-chip--${shown}`]">{{ s.labels[shown] }}</p>
        <p class="page-lead">{{ lead }}</p>

        <p v-if="deadline" :class="['status-deadline', `status-deadline--${shown}`]">
          <span class="status-deadline__label">{{ deadline.label }}</span>
          <strong>{{ deadline.text }}</strong>
        </p>

        <PayCard v-if="pay" :booking="status" :pay="pay" :lang="lang" />

        <div v-if="shown === 'confirmed'" class="status-actions">
          <button type="button" class="button" @click="addToCalendar">{{ s.addToCalendar }}</button>
          <p class="form-note">{{ s.calendarHint }}</p>
        </div>

        <section class="status-next" aria-labelledby="status-next-title">
          <h2 id="status-next-title" class="subhead">{{ s.nextTitle }}</h2>
          <ul class="status-next__list">
            <li v-for="line in next" :key="line">{{ line }}</li>
          </ul>
        </section>

        <div v-if="showNextCta" class="status-actions">
          <RouterLink v-if="retryStay" class="button" :to="cabinTo">{{ s.newRequest }}</RouterLink>
          <RouterLink :class="['button', { 'button--ghost': retryStay }]" :to="findOtherTo">{{ s.findOther }}</RouterLink>
          <RouterLink v-if="!retryStay && cabin" class="button button--ghost" :to="cabinTo">{{ s.viewCabin(cabinName) }}</RouterLink>
        </div>

        <section class="status-summary" aria-labelledby="status-summary-title">
          <h2 id="status-summary-title" class="subhead">{{ s.summary }}</h2>
          <dl class="summary-list">
            <div>
              <dt>{{ s.cabin }}</dt>
              <dd>
                <RouterLink v-if="cabin" :to="{ name: routeName('cabin', lang), params: { slug: status.cabinId } }">{{ cabinName }}</RouterLink>
                <template v-else>{{ cabinName }}</template>
              </dd>
            </div>
            <div><dt>{{ s.arrival }}</dt><dd>{{ dateFmt(status.checkIn) }}</dd></div>
            <div><dt>{{ s.departure }}</dt><dd>{{ dateFmt(status.checkOut) }}</dd></div>
            <div><dt>{{ s.guests }}</dt><dd>{{ s.guestCount(status.guests) }}</dd></div>
            <template v-if="breakdown">
              <div><dt>{{ s.nights(breakdown.nights) }}</dt><dd>{{ s.nightsLine(breakdown.nights, formatNok(breakdown.priceNight, lang)) }}</dd></div>
              <div v-if="breakdown.cleaningFee > 0"><dt>{{ s.cleaning }}</dt><dd>{{ formatNok(breakdown.cleaningFee, lang) }}</dd></div>
              <div class="summary-list__total"><dt>{{ s.total }}</dt><dd>{{ formatNok(status.total, lang) }}</dd></div>
            </template>
            <template v-else>
              <div><dt>{{ s.stay }}</dt><dd>{{ s.nights(nights) }}</dd></div>
              <div class="summary-list__total"><dt>{{ s.totalAtBooking }}</dt><dd>{{ formatNok(status.total, lang) }}</dd></div>
            </template>
          </dl>
          <p v-if="shown === 'confirmed' && paid" class="status-paid" role="status">{{ s.paid }}</p>
        </section>

        <section v-if="payment" class="terms">
          <h2 class="subhead">{{ pay ? s.pay.terms : s.payment }}</h2>
          <div :lang="payment.lang !== lang ? payment.lang : undefined"><ProseText :text="payment.text" /></div>
        </section>

        <div class="notice notice--info">
          <p>{{ s.keepLink }}</p>
          <p>
            <button type="button" class="button button--ghost button--small" @click="copy">{{ s.copy }}</button>
            <span class="muted" role="status"> {{ copyNote }}</span>
          </p>
          <p>{{ shown === 'pending' ? s.questionsPending : s.questions }}</p>
        </div>
      </template>

      <template v-else-if="phase === 'missing'">
        <p class="page-lead">{{ s.notFound }}</p>
        <p class="muted">{{ s.notFoundHint }}</p>
        <div class="status-actions">
          <RouterLink class="button" :to="{ name: routeName('cabins', lang) }">{{ site.toCabins }}</RouterLink>
          <RouterLink class="button button--ghost" :to="{ name: routeName('home', lang) }">{{ site.toFront }}</RouterLink>
        </div>
      </template>
      <NoticeBox v-else-if="phase === 'error'" tone="error" :action="t.retry" @action="load"><p>{{ canRead ? t.loadError : t.notConfigured }}</p></NoticeBox>
      <p v-else class="muted" role="status">{{ s.loading }}</p>
    </div>
  </section>
</template>
