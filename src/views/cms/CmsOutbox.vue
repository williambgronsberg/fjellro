<script setup lang="ts">
/* Emails waiting to be sent by hand (no mail server on the free plan). */
import { computed, ref } from "vue";
import { millis } from "../../lib/core.ts";
import { deleteMail, markSent, myOutbox } from "../../cms/api.ts";
import { mailto } from "../../cms/mail.ts";
import { askConfirm } from "../../cms/confirm.ts";
import { refreshCounts } from "../../cms/counts.ts";
import { attempt, dateTime, notify } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";

const { data, loading, error, reload } = useLoad(myOutbox);
const showSent = ref(false);
const rows = computed(() => (data.value || []).filter((m) => showSent.value || !m.sentAt));

async function setSent(id: string, sent: boolean) {
  const ok = await attempt(() => markSent(id, sent), sent ? "Markert som sendt." : "Flyttet tilbake til utboksen.");
  if (ok !== undefined) {
    await reload();
    refreshCounts(true);
  }
}
async function remove(id: string) {
  const yes = await askConfirm({ title: "Slette e-posten?", text: "E-posten fjernes fra utboksen. Har du ikke sendt den, får gjesten den ikke.", confirm: "Slett", danger: true });
  if (yes === null) return;
  const ok = await attempt(() => deleteMail(id), "Slettet.");
  if (ok !== undefined) {
    await reload();
    refreshCounts(true);
  }
}
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify("Teksten er kopiert.");
  } catch {
    notify("Kunne ikke kopiere. Marker teksten og kopier den selv.", "error");
  }
}
</script>

<template>
  <h1 class="cms-title" tabindex="-1">Utboks</h1>
  <p class="cms-lead">Nettstedet sender ikke e-post selv. Åpne meldingen i e-postprogrammet ditt (eller kopier teksten), send den, og marker den som sendt.</p>
  <div class="cms-field cms-field--check">
    <input id="show-sent" v-model="showSent" type="checkbox">
    <label for="show-sent">Vis også sendte</label>
  </div>
  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert">
    <p>{{ error }}</p>
    <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="reload">Prøv igjen</button>
  </div>
  <template v-else>
    <article v-for="m in rows" :key="m.id" :class="['cms-card', 'cms-mail', { 'is-sent': m.sentAt }]">
      <h2 class="cms-card__title">{{ m.subject }}</h2>
      <p class="muted">
        Til {{ m.to }} · laget {{ dateTime(millis(m.createdAt)) }}
        <template v-if="m.sentAt"> · sendt {{ dateTime(millis(m.sentAt)) }}</template>
        · <RouterLink :to="`/cms/booking/${m.bookingId}`">bookingen</RouterLink>
      </p>
      <pre class="cms-mail__body">{{ m.body }}</pre>
      <div class="cms-actions">
        <a class="cms-button cms-button--small" :href="mailto(m.to, m.subject, m.body)">Åpne i e-postprogrammet</a>
        <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="copy(m.body)">Kopier tekst</button>
        <button v-if="!m.sentAt" class="cms-button cms-button--ghost cms-button--small" type="button" @click="setSent(m.id, true)">Marker som sendt</button>
        <button v-else class="cms-button cms-button--ghost cms-button--small" type="button" @click="setSent(m.id, false)">Ikke sendt likevel</button>
        <button class="cms-button cms-button--danger cms-button--small" type="button" @click="remove(m.id)">Slett</button>
      </div>
    </article>
    <p v-if="!rows.length">{{ showSent ? "Utboksen er tom." : "Ingen e-poster venter. Bra jobbet." }}</p>
  </template>
</template>
