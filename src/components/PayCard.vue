<script setup lang="ts">
/* The guest's payment details once the owner has confirmed: amount, account, reference, deadline, each easy to copy. */
import { computed, ref } from "vue";
import { formatNok } from "../lib/core.ts";
import { formatDay, strings } from "../lib/i18n.ts";
import { formatAccount, iban, payReference } from "../lib/payment.ts";
import type { BookingStatusDoc, Lang, PayInfo } from "../lib/types.ts";
import "../styles/booking.css";

const props = defineProps<{ booking: BookingStatusDoc; pay: PayInfo; lang: Lang }>();
const p = computed(() => strings[props.lang].status.pay);
const rows = computed(() => [
  { key: "amount", label: p.value.amount, text: formatNok(props.booking.total, props.lang), copy: String(props.booking.total) },
  { key: "account", label: p.value.account, text: formatAccount(props.pay.account), copy: props.pay.account },
  ...(props.lang === "en" ? [{ key: "iban", label: "IBAN", text: iban(props.pay.account), copy: iban(props.pay.account).replace(/ /g, "") }] : []),
  { key: "holder", label: p.value.holder, text: props.pay.holder, copy: props.pay.holder },
  { key: "reference", label: p.value.reference, text: payReference(props.booking.bookingId), copy: payReference(props.booking.bookingId) },
]);
const due = computed(() => (props.pay.dueDay === null ? "" : formatDay(props.pay.dueDay, props.lang, { weekday: "long", day: "numeric", month: "long" })));

const copied = ref("");
const failed = ref(false);
async function copy(key: string, text: string) {
  failed.value = false;
  try {
    await navigator.clipboard.writeText(text);
    copied.value = key;
  } catch {
    copied.value = "";
    failed.value = true; // the text itself can be selected by hand
  }
}
</script>

<template>
  <section class="pay" aria-labelledby="pay-title">
    <h2 id="pay-title" class="pay__title">{{ p.title }}</h2>
    <p v-if="due" class="pay__due">{{ p.due(due) }}</p>
    <dl class="pay__rows">
      <div v-for="r in rows" :key="r.key">
        <dt>{{ r.label }}</dt>
        <dd>{{ r.text }}</dd>
        <dd><button type="button" :aria-label="p.copyWhat(r.label)" @click="copy(r.key, r.copy)">{{ copied === r.key ? p.copied : p.copy }}</button></dd>
      </div>
    </dl>
    <p class="pay__note">{{ p.note }}</p>
    <p class="visually-hidden" role="status">{{ copied ? p.copied : "" }}</p>
    <p v-if="failed" class="pay__note" role="alert">{{ p.copyFailed }}</p>
  </section>
</template>
