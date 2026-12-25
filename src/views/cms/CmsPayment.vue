<script setup lang="ts">
/* The owner's bank account: entered once, used for every booking they confirm. Private until then. */
import { computed, reactive, ref } from "vue";
import { getOwnerPayment, saveOwnerPayment } from "../../cms/api.ts";
import { useUnsavedGuard } from "../../cms/guard.ts";
import { session } from "../../cms/session.ts";
import { attempt } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";
import { PAY_LIMITS, accountDigits, formatAccount, validAccount } from "../../lib/payment.ts";

const form = reactive({ account: "", holder: "", days: "7" });
const saved = ref("");
const saving = ref(false);
const errors = ref<Partial<Record<keyof typeof form, string>>>({});
const now = computed(() => JSON.stringify(form));
useUnsavedGuard(() => saved.value !== "" && now.value !== saved.value);

const { loading, error, reload } = useLoad(async () => {
  const p = await getOwnerPayment(session.email);
  if (p) Object.assign(form, { account: formatAccount(p.account), holder: p.holder, days: p.days === null ? "" : String(p.days) });
  else form.holder = session.name;
  saved.value = now.value;
  return true;
});

async function save() {
  const days = form.days.trim() === "" ? null : Number(form.days);
  errors.value = {
    ...(validAccount(form.account) ? {} : { account: "Kontonummeret stemmer ikke. Det skal ha 11 siffer. Sjekk at alle er riktige." }),
    ...(form.holder.trim() ? {} : { holder: "Skriv navnet på den som eier kontoen." }),
    ...(days === null || (Number.isInteger(days) && days >= 1 && days <= PAY_LIMITS.days) ? {} : { days: `Skriv et helt tall fra 1 til ${PAY_LIMITS.days}, eller la feltet stå tomt.` }),
  };
  const first = Object.keys(errors.value)[0];
  if (first) return document.getElementById(`pay-${first}`)?.focus();
  saving.value = true;
  const ok = await attempt(() => saveOwnerPayment(session.email, { account: accountDigits(form.account), holder: form.holder.trim(), days }), "Kontonummeret er lagret.");
  saving.value = false;
  if (!ok) return;
  form.account = formatAccount(form.account);
  saved.value = now.value;
}
</script>

<template>
  <h1 class="cms-title" tabindex="-1">Betaling</h1>
  <p class="cms-lead">Legg inn kontonummeret ditt én gang. Når du bekrefter en booking, får gjesten det sammen med beløp, referanse og frist, både i e-posten og på bookingsiden sin.</p>
  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert">
    <p>{{ error }}</p>
    <button class="cms-button cms-button--ghost cms-button--small" type="button" @click="reload">Prøv igjen</button>
  </div>
  <form v-else class="cms-card" novalidate @submit.prevent="save">
    <div class="cms-field">
      <label for="pay-account">Kontonummer</label>
      <input id="pay-account" v-model="form.account" type="text" inputmode="numeric" autocomplete="off" maxlength="16" placeholder="1234 56 78903" :aria-invalid="errors.account ? 'true' : undefined" aria-describedby="pay-account-hint">
      <p id="pay-account-hint" class="cms-hint">{{ errors.account || "Vises aldri på hyttesiden. Bare gjester du har bekreftet, får se det." }}</p>
    </div>
    <div class="cms-field">
      <label for="pay-holder">Mottaker</label>
      <input id="pay-holder" v-model="form.holder" type="text" autocomplete="name" :maxlength="PAY_LIMITS.holder" :aria-invalid="errors.holder ? 'true' : undefined" aria-describedby="pay-holder-hint">
      <p id="pay-holder-hint" class="cms-hint">{{ errors.holder || "Navnet på den som eier kontoen." }}</p>
    </div>
    <div class="cms-field">
      <label for="pay-days">Betalingsfrist, dager etter bekreftelse</label>
      <input id="pay-days" v-model="form.days" type="text" inputmode="numeric" maxlength="2" :aria-invalid="errors.days ? 'true' : undefined" aria-describedby="pay-days-hint">
      <p id="pay-days-hint" class="cms-hint">{{ errors.days || "Fristen blir aldri senere enn ankomst. La stå tomt for ingen frist." }}</p>
    </div>
    <p class="cms-actions"><button class="cms-button" type="submit" :disabled="saving">{{ saving ? "Lagrer …" : "Lagre" }}</button></p>
    <p class="cms-hint">Endrer du kontonummeret, gjelder det bookinger du bekrefter fra nå av. På en bekreftet booking kan du sende det nye nummeret til gjesten med «Oppdater betalingsinfo».</p>
  </form>
</template>
