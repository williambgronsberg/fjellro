<script setup lang="ts">
/* One booking: guest details, the terms they accepted, and the owner's actions. */
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { changeBooking, statusLocation, updatePayInfo } from "../../lib/bookings.ts";
import { allowedActions, effectiveStatus, formatNok, millis, todayOslo, HOLD_MS } from "../../lib/core.ts";
import { db, fs } from "../../lib/firebase.ts";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore/lite";
import { formatDay } from "../../lib/i18n.ts";
import { formatAccount, payInfo, payReference } from "../../lib/payment.ts";
import { loadBookingStatus } from "../../lib/data.ts";
import type { BookingAction, TermsText } from "../../lib/types.ts";
import { getBooking, getCabin, getOwnerPayment, queueMail } from "../../cms/api.ts";
import { ACTION_DONE, ACTION_LABEL, STATUS_LABEL } from "../../cms/labels.ts";
import { guestMail, mailto, type MailKind } from "../../cms/mail.ts";
import { askConfirm } from "../../cms/confirm.ts";
import { refreshCounts } from "../../cms/counts.ts";
import { useUnsavedGuard } from "../../cms/guard.ts";
import { attempt, dateTime, notify } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";

const route = useRoute();
const router = useRouter();
const id = String(route.params.id);
const note = ref("");
const savedNote = ref("");
useUnsavedGuard(() => note.value !== savedNote.value);
const busy = ref(false);
const mail = ref<{ to: string; subject: string; body: string } | null>(null);

const { data, loading, error, reload } = useLoad(async () => {
  const booking = await getBooking(id);
  const cabin = booking ? await getCabin(booking.cabinId).catch(() => null) : null;
  if (booking) {
    // A reload (e.g. after a refused action) must not wipe a note that is typed but not saved.
    const dirty = note.value !== savedNote.value;
    savedNote.value = booking.ownerNote || "";
    if (!dirty) note.value = savedNote.value;
  }
  // Extras: a booking must open even if one of these can't be read.
  const [account, status] = await Promise.all([
    getOwnerPayment(cabin?.ownerEmail || "").catch(() => null),
    booking?.status === "confirmed" ? loadBookingStatus(booking.statusKey).catch(() => null) : null,
  ]);
  return { booking, cabin, account, pay: status?.pay ?? null };
});

const b = computed(() => data.value?.booking || null);
const shown = computed(() => (b.value ? effectiveStatus(b.value) : null));
const actions = computed(() => (b.value ? allowedActions(b.value) : []));
const holdEnds = computed(() => (b.value ? millis(b.value.createdAt) + HOLD_MS : 0));
const day = (d: number) => formatDay(d, "nb");
const statusUrl = computed(() => (b.value ? new URL(router.resolve(statusLocation(b.value.lang, b.value.statusKey)).href, window.location.origin).href : ""));
const holdLeft = computed(() => (b.value ? Math.max(0, Math.round((holdEnds.value - Date.now()) / 3600000)) : 0));
/** The owner has an account number that this guest hasn't been given. */
const payOutdated = computed(() => {
  const d = data.value;
  return b.value?.status === "confirmed" && b.value.payment === "unpaid" && !!d?.account && (d.pay?.account !== d.account.account || d.pay.holder !== d.account.holder);
});
const TERMS: { key: keyof TermsText; label: string }[] = [
  { key: "cancellation", label: "Avbestilling" },
  { key: "deposit", label: "Depositum" },
  { key: "payment", label: "Betaling" },
  { key: "houseRules", label: "Husregler" },
];
const CONFIRM: Partial<Record<BookingAction, { title: string; text: string; confirm: string; danger?: boolean }>> = {
  confirm: { title: "Bekrefte bookingen?", text: "Datoene holdes for gjesten, og en bekreftelse til gjesten legges i utboksen som du sender.", confirm: "Bekreft" },
  decline: { title: "Avslå forespørselen?", text: "Datoene blir ledige igjen. Gjesten får en e-post i utboksen som du sender.", confirm: "Avslå", danger: true },
  cancel: { title: "Avlyse bookingen?", text: "Datoene blir ledige igjen, og gjesten må få beskjed. E-posten legges i utboksen.", confirm: "Avlys bookingen", danger: true },
};

async function act(action: BookingAction) {
  const booking = b.value;
  if (!booking) return;
  let guestNote = "";
  const ask = CONFIRM[action];
  if (ask) {
    const text = action !== "confirm" ? ask.text : data.value?.account
      ? `${ask.text} Gjesten får kontonummer ${formatAccount(data.value.account.account)} (${data.value.account.holder}).`
      : `${ask.text} Obs: eieren har ikke lagt inn kontonummer under Betaling, så gjesten får det ikke automatisk.`;
    const answer = await askConfirm({ ...ask, text, noteLabel: "Melding til gjesten (valgfritt, tas med i e-posten)" });
    if (answer === null) return;
    guestNote = answer;
  }
  const account = data.value?.account;
  const pay = action === "confirm" && account ? payInfo(account, booking.checkIn, todayOslo()) : null;
  busy.value = true;
  const next = await attempt(() => changeBooking(fs, db, booking, action, { note: note.value, pay }), null);
  busy.value = false;
  if (!next) {
    // e.g. the hold ran out, or the rules refused: show the current state
    await reload();
    return;
  }
  notify(ACTION_DONE[action]);
  savedNote.value = note.value; // the action saved the note with it
  refreshCounts(true);
  if (action === "confirm" || action === "decline" || action === "cancel") {
    const message = guestMail(action as MailKind, { ...booking, ...next }, data.value?.cabin || null, statusUrl.value, guestNote, pay);
    const queued = await attempt(
      () => queueMail({ cabinId: booking.cabinId, to: booking.email, subject: message.subject, body: message.body, bookingId: booking.id, lang: booking.lang }),
      null,
    );
    if (queued !== undefined) mail.value = { to: booking.email, ...message };
  }
  await reload();
}

/** After the owner added or changed the account: update the guest's page and queue the email again. */
async function sendPay() {
  const booking = b.value;
  const account = data.value?.account;
  if (!booking || !account) return;
  const yes = await askConfirm({ title: "Oppdatere betalingsinfo?", text: `Gjesten får kontonummer ${formatAccount(account.account)} (${account.holder}) på bookingsiden sin, og en ny e-post legges i utboksen.`, confirm: "Oppdater" });
  if (yes === null) return;
  const pay = payInfo(account, booking.checkIn, todayOslo());
  busy.value = true;
  const ok = await attempt(() => updatePayInfo(fs, db, booking, pay), "Gjesten har fått ny betalingsinfo.");
  busy.value = false;
  if (!ok) return;
  const message = guestMail("confirm", booking, data.value?.cabin || null, statusUrl.value, "", pay);
  const queued = await attempt(() => queueMail({ cabinId: booking.cabinId, to: booking.email, subject: message.subject, body: message.body, bookingId: booking.id, lang: booking.lang }), null);
  if (queued !== undefined) mail.value = { to: booking.email, ...message };
  refreshCounts(true);
  await reload();
}

async function saveNote() {
  const booking = b.value;
  if (!booking) return;
  // A note-only save: same status, payment unchanged.
  busy.value = true;
  const saved = await attempt(async () => {
    await updateDoc(doc(db, "bookings", booking.id), { ownerNote: note.value.slice(0, 2000), updatedAt: serverTimestamp() });
    return true;
  }, "Notatet er lagret.");
  if (saved !== undefined) savedNote.value = note.value;
  busy.value = false;
}

/** Copy the guest's private link (Clipboard API, with a fallback for older browsers and plain http). */
async function copyLink() {
  const text = statusUrl.value;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    if (!ok) return notify("Kunne ikke kopiere. Marker lenken og kopier den selv.", "error");
  }
  notify("Lenken er kopiert.");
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
      <span v-if="shown === 'pending'"><strong>Svar innen {{ dateTime(holdEnds) }}</strong> (norsk tid, om {{ holdLeft }} t), ellers frigis datoene.</span>
    </p>

    <div v-if="mail" class="cms-card cms-card--highlight" role="status">
      <h2 class="cms-card__title">Send e-post til gjesten</h2>
      <p>E-posten er lagt i utboksen. Send den fra din egen e-post, og marker den som sendt i utboksen.</p>
      <p class="cms-actions">
        <a class="cms-button" :href="mailto(mail.to, mail.subject, mail.body)">Åpne i e-postprogrammet</a>
        <RouterLink class="cms-button cms-button--ghost" to="/cms/utboks">Til utboksen</RouterLink>
      </p>
    </div>

    <section class="cms-card cms-card--highlight" aria-labelledby="guest-title">
      <h2 id="guest-title" class="cms-card__title">Gjest</h2>
      <div class="cms-contact">
        <p class="cms-contact__line"><strong>{{ b.name }}</strong><span class="muted">{{ b.lang === "en" ? "skriver engelsk" : "skriver norsk" }}</span></p>
        <p v-if="b.phone" class="cms-contact__line">
          <span class="cms-contact__value">{{ b.phone }}</span>
          <a class="cms-button cms-button--small" :href="`tel:${b.phone.replace(/[^+\d]/g, '')}`" :aria-label="`Ring ${b.name}`">Ring</a>
        </p>
        <p class="cms-contact__line">
          <span class="cms-contact__value">{{ b.email }}</span>
          <a class="cms-button cms-button--ghost cms-button--small" :href="mailto(b.email, `Din booking: ${data?.cabin?.name.nb || b.cabinId}`, '')" :aria-label="`Send e-post til ${b.name}`">Send e-post</a>
        </p>
      </div>
      <template v-if="b.message">
        <h3 class="cms-subhead">Melding fra gjesten</h3>
        <p class="cms-message">{{ b.message }}</p>
      </template>
    </section>

    <div class="cms-columns">
      <section class="cms-card">
        <h2 class="cms-card__title">Opphold</h2>
        <dl class="cms-dl">
          <div><dt>Hytte</dt><dd><RouterLink :to="`/cms/hytte/${b.cabinId}`">{{ data?.cabin?.name.nb || b.cabinId }}</RouterLink></dd></div>
          <div><dt>Ankomst</dt><dd>{{ day(b.checkIn) }}</dd></div>
          <div><dt>Avreise</dt><dd>{{ day(b.checkOut) }}</dd></div>
          <div><dt>Netter</dt><dd>{{ b.nights }}</dd></div>
          <div><dt>Gjester</dt><dd>{{ b.guests }}</dd></div>
          <div><dt>Sendt inn</dt><dd>{{ dateTime(millis(b.createdAt)) }}</dd></div>
        </dl>
      </section>
      <section class="cms-card">
        <h2 class="cms-card__title">Pris</h2>
        <dl class="cms-price">
          <div><dt>{{ b.nights }} {{ b.nights === 1 ? "natt" : "netter" }} × {{ formatNok(b.priceNight) }}</dt><dd>{{ formatNok(b.nights * b.priceNight) }}</dd></div>
          <div v-if="b.cleaningFee"><dt>Vask</dt><dd>{{ formatNok(b.cleaningFee) }}</dd></div>
          <div class="cms-price__total"><dt>Totalt</dt><dd>{{ formatNok(b.total) }}</dd></div>
        </dl>
        <p class="cms-hint">{{ b.payment === "paid" ? "Markert som betalt." : "Betaling skjer utenfor nettstedet." }}</p>
        <dl v-if="data?.pay" class="cms-dl">
          <div><dt>Konto gjesten har fått</dt><dd>{{ formatAccount(data.pay.account) }}</dd></div>
          <div><dt>Merket med</dt><dd>{{ payReference(b.id) }}</dd></div>
          <div v-if="data.pay.dueDay !== null"><dt>Betalingsfrist</dt><dd>{{ day(data.pay.dueDay) }}</dd></div>
        </dl>
        <p v-if="payOutdated" class="cms-actions"><button class="cms-button cms-button--ghost cms-button--small" type="button" :disabled="busy" @click="sendPay">Oppdater betalingsinfo</button></p>
        <p v-else-if="b.payment === 'unpaid' && !data?.account && (shown === 'pending' || shown === 'confirmed')" class="cms-hint">Kontonummer mangler. Eieren legger det inn under <RouterLink to="/cms/betaling">Betaling</RouterLink>.</p>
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
          :class="['cms-button', { 'cms-button--ghost': a !== 'confirm' && a !== 'markPaid', 'cms-button--danger': a === 'cancel' || a === 'decline', 'cms-button--desk': shown === 'pending' && (a === 'confirm' || a === 'decline') }]"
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
    <section class="cms-card cms-link" aria-labelledby="link-title">
      <h2 id="link-title" class="cms-subhead">Gjestens private lenke</h2>
      <p class="cms-link__url"><a :href="statusUrl" target="_blank" rel="noopener noreferrer">{{ statusUrl }}</a></p>
      <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="copyLink">Kopier lenke</button>
    </section>

    <div v-if="shown === 'pending'" class="cms-quickbar" role="group" aria-label="Svar på forespørselen">
      <button type="button" class="cms-button" :disabled="busy" @click="act('confirm')">{{ ACTION_LABEL.confirm }}</button>
      <button type="button" class="cms-button cms-button--danger" :disabled="busy" @click="act('decline')">{{ ACTION_LABEL.decline }}</button>
    </div>
  </template>
</template>
