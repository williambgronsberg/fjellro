<script setup lang="ts">
/* One booking: guest details, the terms they accepted, and the owner's actions. */
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { changeBooking } from "../../lib/bookings.ts";
import { allowedActions, effectiveStatus, formatNok, millis, HOLD_MS } from "../../lib/core.ts";
import { db, fs } from "../../lib/firebase.ts";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore/lite";
import { formatDay, routeName } from "../../lib/i18n.ts";
import type { BookingAction, TermsText } from "../../lib/types.ts";
import { getBooking, getCabin, queueMail } from "../../cms/api.ts";
import { ACTION_DONE, ACTION_LABEL, STATUS_LABEL } from "../../cms/labels.ts";
import { guestMail, mailto, type MailKind } from "../../cms/mail.ts";
import { attempt, dateTime, notify } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";

const route = useRoute();
const router = useRouter();
const id = String(route.params.id);
const note = ref("");
const busy = ref(false);
const mail = ref<{ to: string; subject: string; body: string } | null>(null);

const { data, loading, error, reload } = useLoad(async () => {
  const booking = await getBooking(id);
  const cabin = booking ? await getCabin(booking.cabinId).catch(() => null) : null;
  if (booking) note.value = booking.ownerNote || "";
  return { booking, cabin };
});

const b = computed(() => data.value?.booking || null);
const shown = computed(() => (b.value ? effectiveStatus(b.value) : null));
const actions = computed(() => (b.value ? allowedActions(b.value) : []));
const holdEnds = computed(() => (b.value ? millis(b.value.createdAt) + HOLD_MS : 0));
const day = (d: number) => formatDay(d, "nb");
const statusUrl = computed(() => (b.value ? new URL(router.resolve({ name: routeName("booking", b.value.lang), params: { id: b.value.statusKey } }).href, window.location.origin).href : ""));
const TERMS: { key: keyof TermsText; label: string }[] = [
  { key: "cancellation", label: "Avbestilling" },
  { key: "deposit", label: "Depositum" },
  { key: "payment", label: "Betaling" },
  { key: "houseRules", label: "Husregler" },
];
const CONFIRM_TEXT: Partial<Record<BookingAction, string>> = {
  decline: "Avslå bookingforespørselen? Datoene blir ledige igjen.",
  cancel: "Avlyse en bekreftet booking? Datoene blir ledige igjen, og gjesten må få beskjed.",
};

async function act(action: BookingAction) {
  const booking = b.value;
  if (!booking) return;
  if (CONFIRM_TEXT[action] && !window.confirm(CONFIRM_TEXT[action])) return;
  busy.value = true;
  const next = await attempt(() => changeBooking(fs, db, booking, action, { note: note.value }), null);
  busy.value = false;
  if (!next) {
    // e.g. the hold ran out, or the rules refused: show the current state
    await reload();
    return;
  }
  notify(ACTION_DONE[action]);
  if (action === "confirm" || action === "decline" || action === "cancel") {
    const message = guestMail(action as MailKind, { ...booking, ...next }, data.value?.cabin || null, statusUrl.value, "");
    const queued = await attempt(
      () => queueMail({ ownerEmail: booking.ownerEmail, to: booking.email, subject: message.subject, body: message.body, bookingId: booking.id, lang: booking.lang }),
      null,
    );
    if (queued !== undefined) mail.value = { to: booking.email, ...message };
  }
  await reload();
}

async function saveNote() {
  const booking = b.value;
  if (!booking) return;
  // A note-only save: same status, payment unchanged.
  busy.value = true;
  await attempt(async () => {
    await updateDoc(doc(db, "bookings", booking.id), { ownerNote: note.value.slice(0, 2000), updatedAt: serverTimestamp() });
  }, "Notatet er lagret.");
  busy.value = false;
}
</script>

<template>
  <p class="cms-back"><RouterLink to="/cms/bookinger">← Alle bookinger</RouterLink></p>
  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert">
    <p>{{ error }}</p>
    <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="reload">Prøv igjen</button>
  </div>
  <template v-else-if="!b">
    <h1 class="cms-title" tabindex="-1">Fant ikke bookingen</h1>
    <p>Den finnes ikke, eller du har ikke tilgang til den.</p>
  </template>

  <template v-else>
    <h1 class="cms-title" tabindex="-1">{{ b.name }}</h1>
    <p class="cms-lead">
      <span :class="['cms-status', `cms-status--${shown}`]">{{ STATUS_LABEL[shown!] }}</span>
      <span v-if="b.payment === 'paid'" class="cms-badge cms-badge--ok">betalt</span>
      <span v-if="shown === 'pending'" class="muted"> · Svar innen {{ dateTime(holdEnds) }}, ellers frigis datoene.</span>
    </p>

    <div v-if="mail" class="cms-card cms-card--highlight" role="status">
      <h2 class="cms-card__title">Send e-post til gjesten</h2>
      <p>E-posten er lagt i utboksen. Send den fra din egen e-post, og marker den som sendt i utboksen.</p>
      <p class="cms-actions">
        <a class="cms-button" :href="mailto(mail.to, mail.subject, mail.body)">Åpne i e-postprogrammet</a>
        <RouterLink class="cms-button cms-button--ghost" to="/cms/utboks">Til utboksen</RouterLink>
      </p>
    </div>

    <div class="cms-columns">
      <section class="cms-card">
        <h2 class="cms-card__title">Opphold</h2>
        <dl class="cms-dl">
          <div><dt>Hytte</dt><dd><RouterLink :to="`/cms/hytte/${b.cabinId}`">{{ data?.cabin?.name.nb || b.cabinId }}</RouterLink></dd></div>
          <div><dt>Ankomst</dt><dd>{{ day(b.checkIn) }}</dd></div>
          <div><dt>Avreise</dt><dd>{{ day(b.checkOut) }}</dd></div>
          <div><dt>Netter</dt><dd>{{ b.nights }}</dd></div>
          <div><dt>Gjester</dt><dd>{{ b.guests }}</dd></div>
          <div><dt>Pris</dt><dd>{{ b.nights }} × {{ formatNok(b.priceNight) }}<template v-if="b.cleaningFee"> + vask {{ formatNok(b.cleaningFee) }}</template> = <strong>{{ formatNok(b.total) }}</strong></dd></div>
          <div><dt>Sendt</dt><dd>{{ dateTime(millis(b.createdAt)) }}</dd></div>
        </dl>
      </section>
      <section class="cms-card">
        <h2 class="cms-card__title">Gjest</h2>
        <dl class="cms-dl">
          <div><dt>Navn</dt><dd>{{ b.name }}</dd></div>
          <div><dt>E-post</dt><dd><a :href="`mailto:${encodeURIComponent(b.email)}`">{{ b.email }}</a></dd></div>
          <div v-if="b.phone"><dt>Telefon</dt><dd><a :href="`tel:${encodeURIComponent(b.phone)}`">{{ b.phone }}</a></dd></div>
          <div><dt>Språk</dt><dd>{{ b.lang === "en" ? "Engelsk" : "Norsk" }}</dd></div>
        </dl>
        <template v-if="b.message">
          <h3 class="cms-subhead">Melding</h3>
          <p class="cms-message">{{ b.message }}</p>
        </template>
      </section>
    </div>

    <section class="cms-card">
      <h2 class="cms-card__title">Handlinger</h2>
      <div class="cms-field">
        <label for="owner-note">Ditt notat (bare for deg)</label>
        <textarea id="owner-note" v-model="note" rows="3" maxlength="2000" />
      </div>
      <div class="cms-actions">
        <button
          v-for="a in actions"
          :key="a"
          type="button"
          :class="['cms-button', { 'cms-button--ghost': a !== 'confirm' && a !== 'markPaid', 'cms-button--danger': a === 'cancel' || a === 'decline' }]"
          :disabled="busy"
          @click="act(a)"
        >
          {{ ACTION_LABEL[a] }}
        </button>
        <button class="cms-button cms-button--ghost" type="button" :disabled="busy" @click="saveNote">Lagre notat</button>
      </div>
      <p v-if="shown === 'expired'" class="cms-hint">Forespørselen ble ikke besvart innen 72 timer, så datoene er ledige igjen. Du kan avslå den for å rydde.</p>
      <p v-if="shown === 'confirmed'" class="cms-hint">Betaling skjer utenfor nettstedet. Marker bookingen som betalt når pengene er mottatt.</p>
    </section>

    <section class="cms-card">
      <h2 class="cms-card__title">Vilkår gjesten godtok</h2>
      <p>Versjon {{ b.terms.version }}, godtatt {{ dateTime(millis(b.createdAt)) }}.</p>
      <details>
        <summary>Vis vilkårene slik de var</summary>
        <dl class="cms-dl cms-dl--stacked">
          <template v-for="t in TERMS" :key="t.key">
            <div v-if="b.terms[b.lang][t.key] || b.terms.nb[t.key]">
              <dt>{{ t.label }}</dt>
              <dd class="cms-message">{{ b.terms[b.lang][t.key] || b.terms.nb[t.key] }}</dd>
            </div>
          </template>
        </dl>
      </details>
    </section>
    <p class="muted">Gjestens private lenke: <a :href="statusUrl" target="_blank" rel="noopener noreferrer">{{ statusUrl }}</a></p>
  </template>
</template>
