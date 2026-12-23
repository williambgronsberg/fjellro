<script setup lang="ts">
/*
 * Calendar, price, the owner's terms and the booking request form.
 * The booking itself is one Firestore transaction (src/lib/bookings.ts);
 * firestore.rules refuses it if any night was taken in the meantime.
 */
import { computed, nextTick, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { forgetWeeks } from "../lib/availability-search.ts";
import { BookingError, createBooking, loadWeeks, statusLocation } from "../lib/bookings.ts";
import { LIMITS, MAX_NIGHTS, formatNok, guestFields, minNightsOf, nightStates, quote, stayError } from "../lib/core.ts";
import { db, fs } from "../lib/firebase.ts";
import { routeName, strings } from "../lib/i18n.ts";
import type { Cabin, Lang } from "../lib/types.ts";
import AvailabilityCalendar from "./AvailabilityCalendar.vue";
import BookingPrice from "./BookingPrice.vue";
import TermsSection from "./TermsSection.vue";

type Stay = { checkIn: number | null; checkOut: number | null };
const props = defineProps<{ cabin: Cabin; lang: Lang; initial?: { checkIn: number; checkOut: number } | null; initialGuests?: number | null }>();
const emit = defineEmits<{ stay: [stay: Stay]; stale: [] }>();
const router = useRouter();
const t = computed(() => strings[props.lang]);
const f = computed(() => t.value.form);

const stay = ref<Stay>({ checkIn: null, checkOut: null });
const form = reactive({ guests: 2, name: "", email: "", phone: "", message: "", accept: false });
const sending = ref(false);
type FieldError = { field: string | null; code: string };
const errors = ref<FieldError[]>([]);
const errorBox = ref<HTMLElement | null>(null);
const calendar = ref<InstanceType<typeof AvailabilityCalendar> | null>(null);
const terms = ref<InstanceType<typeof TermsSection> | null>(null);

const bookable = computed(() => Number.isInteger(props.cabin.priceNight));
const maxGuests = computed(() => props.cabin.sleeps || 10);
if (form.guests > maxGuests.value) form.guests = maxGuests.value;
const q = computed(() => (stay.value.checkIn !== null && stay.value.checkOut !== null ? quote(props.cabin, stay.value.checkIn, stay.value.checkOut) : null));
const nok = (n: number) => formatNok(n, props.lang);
const minNights = computed(() => minNightsOf(props.cabin));

// Guests from the link (?gjester=): applied after mount so the prerendered markup matches.
onMounted(() => {
  const g = props.initialGuests;
  if (g && g >= 1 && g <= maxGuests.value) form.guests = g;
});

function onChange(sel: Stay) {
  stay.value = sel;
  emit("stay", sel);
}

const loadStates = async (from: number, to: number) => nightStates(await loadWeeks(fs, db, props.cabin.slug, from, to), from, to);

function errorText(code: string) {
  const e = (t.value.errors as Record<string, string | ((n: number) => string)>)[code];
  return typeof e === "function" ? e(minNights.value) : e || t.value.errors.generic;
}
const fieldError = (name: string) => errors.value.find((e) => e.field === name);
/** "Navn: fyll ut dette feltet." for the summary list. */
function summaryText(e: FieldError) {
  const text = errorText(e.code);
  const label = e.field ? f.value.fieldLabels[e.field] : "";
  return label ? `${label}: ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;
}

async function show(list: FieldError[]) {
  errors.value = list;
  if (list.length) {
    await nextTick();
    errorBox.value?.focus();
  }
}

/** Move to the field an error is about (the calendar for dates). */
function focusField(field: string) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const target = field === "dates" ? document.querySelector<HTMLElement>('#calendar [data-day][tabindex="0"]') : document.getElementById(`f-${field}`);
  if (!target) return;
  target.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  target.focus({ preventScroll: true });
}

const DATE_CODES = ["checkInMissing", "checkOutMissing", "pastDate", "afterCheckIn", "minNights", "tooManyNights"];

async function submit() {
  if (sending.value) return;
  const list: FieldError[] = [];
  const problem = stayError(props.cabin, stay.value.checkIn, stay.value.checkOut, Number(form.guests));
  if (problem) list.push({ field: problem === "tooManyGuests" || problem === "guestsMissing" ? "guests" : DATE_CODES.includes(problem) ? "dates" : null, code: problem });
  const contact = { name: form.name, email: form.email, phone: form.phone, message: form.message };
  for (const [k, code] of Object.entries(guestFields(contact).errors)) list.push({ field: k, code: code as string });
  if (!form.accept) list.push({ field: "terms", code: "terms" });
  if (list.length) return show(list);

  sending.value = true;
  try {
    const id = await createBooking(fs, db, {
      cabin: props.cabin,
      checkIn: stay.value.checkIn,
      checkOut: stay.value.checkOut,
      guests: Number(form.guests),
      contact,
      lang: props.lang,
      termsAccepted: true,
    });
    forgetWeeks(); // the listings page must not show these nights as free from its cache
    await router.push(statusLocation(props.lang, id));
  } catch (err) {
    if (err instanceof BookingError && err.code === "contact") {
      await show(Object.entries(err.fields).map(([k, code]) => ({ field: k, code })));
    } else if (err instanceof BookingError) {
      await show([{ field: null, code: err.code }]);
      if (err.code === "unavailable") calendar.value?.reload();
      else if (err.code === "changed") emit("stale"); // the page re-reads the cabin; dates and input stay
    } else {
      console.error(err);
      await show([{ field: null, code: "generic" }]);
    }
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <section id="booking" class="booking" aria-labelledby="booking-title">
    <h2 id="booking-title" class="section__title">{{ f.title }}</h2>
    <p>{{ f.intro }}</p>

    <div class="booking__layout">
      <div class="booking__calendar">
        <h3 class="subhead">{{ t.calendar.title }}</h3>
        <p class="muted">{{ t.calendar.intro }} {{ t.minNights(minNights) }}.</p>
        <ClientOnly>
          <AvailabilityCalendar ref="calendar" :lang="lang" :load-states="loadStates" :min-nights="minNights" :max-nights="MAX_NIGHTS" :initial="initial" :total-text="q ? t.calendar.total(nok(q.total)) : ''" @change="onChange" />
          <template #placeholder><p class="muted">{{ t.loading }}</p></template>
        </ClientOnly>
        <p v-if="fieldError('dates')" id="err-dates" class="field__error">{{ errorText(fieldError('dates')!.code) }}</p>
      </div>

      <div class="booking__side">
        <BookingPrice :cabin="cabin" :lang="lang" :quote="q" live />
      </div>
    </div>

    <TermsSection ref="terms" :terms="cabin.terms" :lang="lang" />

    <form v-if="bookable" id="request" class="booking-form" novalidate @submit.prevent="submit">
      <div v-if="errors.length" ref="errorBox" class="form-errors" tabindex="-1">
        <p>{{ f.errorSummary }}</p>
        <ul>
          <li v-for="(e, i) in errors" :key="i">
            <a v-if="e.field" :href="e.field === 'dates' ? '#calendar' : `#f-${e.field}`" @click.prevent="focusField(e.field)">{{ summaryText(e) }}</a>
            <template v-else>{{ summaryText(e) }}</template>
          </li>
        </ul>
      </div>

      <div class="field-row">
        <div class="field">
          <label for="f-guests">{{ f.guests }}</label>
          <select id="f-guests" v-model.number="form.guests" required :aria-invalid="fieldError('guests') ? 'true' : undefined" :aria-describedby="fieldError('guests') ? 'err-guests' : undefined">
            <option v-for="n in maxGuests" :key="n" :value="n">{{ n }}</option>
          </select>
          <p v-if="fieldError('guests')" id="err-guests" class="field__error">{{ errorText(fieldError('guests')!.code) }}</p>
        </div>
      </div>

      <div class="field">
        <label for="f-name">{{ f.name }}</label>
        <input id="f-name" v-model="form.name" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="next" required :maxlength="LIMITS.name" :aria-invalid="fieldError('name') ? 'true' : undefined" :aria-describedby="fieldError('name') ? 'err-name' : undefined">
        <p v-if="fieldError('name')" id="err-name" class="field__error">{{ errorText(fieldError('name')!.code) }}</p>
      </div>

      <div class="field-row">
        <div class="field">
          <label for="f-email">{{ f.email }}</label>
          <input id="f-email" v-model="form.email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" enterkeyhint="next" required :maxlength="LIMITS.email" :aria-invalid="fieldError('email') ? 'true' : undefined" :aria-describedby="fieldError('email') ? 'err-email' : undefined">
          <p v-if="fieldError('email')" id="err-email" class="field__error">{{ errorText(fieldError('email')!.code) }}</p>
        </div>
        <div class="field">
          <label for="f-phone">{{ f.phone }}</label>
          <input id="f-phone" v-model="form.phone" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="next" :maxlength="LIMITS.phone" :aria-invalid="fieldError('phone') ? 'true' : undefined" :aria-describedby="fieldError('phone') ? 'err-phone' : undefined">
          <p v-if="fieldError('phone')" id="err-phone" class="field__error">{{ errorText(fieldError('phone')!.code) }}</p>
        </div>
      </div>

      <div class="field">
        <label for="f-message">{{ f.message }}</label>
        <textarea id="f-message" v-model="form.message" rows="4" enterkeyhint="enter" :maxlength="LIMITS.message" :aria-invalid="fieldError('message') ? 'true' : undefined" :aria-describedby="fieldError('message') ? 'err-message' : undefined" />
        <p v-if="fieldError('message')" id="err-message" class="field__error">{{ errorText(fieldError('message')!.code) }}</p>
      </div>

      <p v-if="q" class="booking-form__total">{{ t.cabinPage.totalFor(q.nights) }} <strong>{{ nok(q.total) }}</strong></p>

      <div class="field field--check">
        <input id="f-terms" v-model="form.accept" type="checkbox" required :aria-invalid="fieldError('terms') ? 'true' : undefined" :aria-describedby="fieldError('terms') ? 'err-terms' : undefined">
        <label for="f-terms">{{ f.termsAccept(cabin.terms?.version || 1) }}</label>
        <p class="field__hint"><a class="terms-link" href="#vilkar" @click.prevent="terms?.show()">{{ f.readTerms }}</a></p>
        <p v-if="fieldError('terms')" id="err-terms" class="field__error">{{ errorText('terms') }}</p>
      </div>

      <p class="form-note">
        {{ f.privacy }}
        <RouterLink :to="{ name: routeName('privacy', lang) }">{{ f.privacyLink }}</RouterLink>.
      </p>
      <button class="button" type="submit" :disabled="sending" :aria-busy="sending ? 'true' : undefined">{{ sending ? f.sending : f.submit }}</button>
    </form>
  </section>
</template>
