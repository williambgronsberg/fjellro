<script setup lang="ts">
/*
 * Booking as a card with four steps: dates, guests, contact details, review.
 * It is a native modal <dialog> (a full-screen sheet on phones), so the
 * guest never scrolls the page to book. Picking the departure day moves on
 * to the next step by itself. Whether it is open lives in the URL
 * (#booking, see CabinPage), so the browser's Back button closes it.
 *
 * It stays mounted while closed: dates and typed text survive closing it.
 * The booking itself is one Firestore transaction (src/lib/bookings.ts);
 * firestore.rules refuses it if any night was taken in the meantime.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { forgetWeeks } from "../lib/availability-search.ts";
import { BookingError, createBooking, loadWeeks, statusLocation } from "../lib/bookings.ts";
import { LIMITS, MAX_GUESTS, MAX_NIGHTS, formatNok, guestFields, minNightsOf, nightStates, quote, stayError } from "../lib/core.ts";
import { db, fs } from "../lib/firebase.ts";
import { formatDay, routeName, strings } from "../lib/i18n.ts";
import type { Cabin, Lang } from "../lib/types.ts";
import AvailabilityCalendar from "./AvailabilityCalendar.vue";
import BookingPrice from "./BookingPrice.vue";
import TermsSection from "./TermsSection.vue";
import "../styles/booking.css";

type Stay = { checkIn: number | null; checkOut: number | null };
type Step = 1 | 2 | 3 | 4;
const props = defineProps<{ open: boolean; cabin: Cabin; name: string; lang: Lang; initial?: { checkIn: number; checkOut: number } | null; initialGuests?: number | null }>();
const emit = defineEmits<{ close: []; stay: [stay: Stay]; stale: [] }>();
const router = useRouter();
const t = computed(() => strings[props.lang]);
const f = computed(() => t.value.form);
const b = computed(() => t.value.book);
const nok = (n: number) => formatNok(n, props.lang);

const step = ref<Step>(1);
const stay = ref<Stay>({ checkIn: null, checkOut: null });
const form = reactive({ guests: 2, name: "", email: "", phone: "", message: "", accept: false });
const sending = ref(false);
const errors = ref<Record<string, string>>({});
/** A problem with the booking as a whole (dates just taken, price changed …). */
const notice = ref("");

const dialog = ref<HTMLDialogElement | null>(null);
const body = ref<HTMLElement | null>(null);
const calendar = ref<InstanceType<typeof AvailabilityCalendar> | null>(null);

const maxGuests = computed(() => Math.min(props.cabin.sleeps || 10, MAX_GUESTS));
if (form.guests > maxGuests.value) form.guests = maxGuests.value;
const minNights = computed(() => minNightsOf(props.cabin));
const q = computed(() => (stay.value.checkIn !== null && stay.value.checkOut !== null ? quote(props.cabin, stay.value.checkIn, stay.value.checkOut) : null));
const day = (d: number | null) => (d === null ? "" : formatDay(d, props.lang, { weekday: "short", day: "numeric", month: "short" }));
const range = computed(() => (q.value ? `${day(stay.value.checkIn)} – ${day(stay.value.checkOut)}` : ""));
const contact = computed(() => ({ name: form.name, email: form.email, phone: form.phone, message: form.message }));

// ----- opening and closing ------------------------------------------------

async function sync() {
  await nextTick();
  const d = dialog.value;
  if (!d) return;
  if (props.open && !d.open) {
    d.showModal();
    focusStep();
  } else if (!props.open && d.open) d.close();
}
watch(() => props.open, sync);

// One month at a time on narrow screens, two side by side otherwise.
const narrow = ref(false);
let media: MediaQueryList | undefined;
const onMedia = () => (narrow.value = Boolean(media?.matches));
onMounted(() => {
  media = window.matchMedia("(max-width: 43.99rem)");
  onMedia();
  media.addEventListener("change", onMedia);
  const g = props.initialGuests; // from the link (?gjester=)
  if (g && g >= 1 && g <= maxGuests.value) form.guests = g;
  void sync();
});
onBeforeUnmount(() => {
  media?.removeEventListener("change", onMedia);
  clearTimeout(advance);
});

function onBackdrop(e: MouseEvent) {
  if (e.target === dialog.value) emit("close");
}

// An error goes away as soon as its field is changed.
for (const k of ["name", "email", "phone", "message"] as const) watch(() => form[k], () => delete errors.value[k]);
watch(() => form.accept, () => delete errors.value.terms);

// ----- steps ----------------------------------------------------------------

const labels = computed(() => b.value.steps);
const stayOk = computed(() => stayError(props.cabin, stay.value.checkIn, stay.value.checkOut, 1) === null);
const contactOk = computed(() => Object.keys(guestFields(contact.value).errors).length === 0);
/** Can the guest jump to this step? Only when everything before it is filled in. */
const reachable = (n: number) => n === 1 || (stayOk.value && (n <= 3 || contactOk.value));

function focusStep() {
  if (body.value) body.value.scrollTop = 0;
  dialog.value?.querySelector<HTMLElement>(`[data-step="${step.value}"] .book__heading`)?.focus({ preventScroll: true });
}

async function goTo(n: number, message = "") {
  clearTimeout(advance);
  step.value = n as Step;
  errors.value = {};
  notice.value = message;
  await nextTick();
  if (props.open) focusStep();
}

/** Picking the departure day finishes step 1: show the choice for a moment, then move on. */
let advance: ReturnType<typeof setTimeout> | undefined;
function onStay(s: Stay) {
  clearTimeout(advance);
  stay.value = s;
  emit("stay", s);
}
function onPicked() {
  notice.value = "";
  advance = setTimeout(() => step.value === 1 && goTo(2), 550);
}
/** Dates carried over from the search are already chosen, so the card opens on guests. */
function onRestored() {
  if (step.value === 1) void goTo(2);
}

async function showErrors(list: Record<string, string>) {
  errors.value = list;
  await nextTick();
  dialog.value?.querySelector<HTMLElement>('[data-step] [aria-invalid="true"]')?.focus();
}

function errorText(code: string) {
  const e = (t.value.errors as Record<string, string | ((n: number) => string)>)[code];
  return typeof e === "function" ? e(minNights.value) : e || t.value.errors.generic;
}

function contactErrors(): Record<string, string> {
  return Object.fromEntries(Object.entries(guestFields(contact.value).errors).map(([k, v]) => [k, v as string]));
}

/** Next, or send on the last step. Enter in a field does the same. */
function next() {
  if (step.value === 1) {
    const problem = stayError(props.cabin, stay.value.checkIn, stay.value.checkOut, 1);
    if (problem) notice.value = errorText(problem);
    else void goTo(2);
  } else if (step.value === 2) {
    const long = contactErrors().message;
    if (long) void showErrors({ message: long });
    else void goTo(3);
  } else if (step.value === 3) {
    const list = contactErrors();
    if (Object.keys(list).length) void showErrors(list);
    else void goTo(4);
  } else void submit();
}

async function submit() {
  if (sending.value) return;
  const problem = stayError(props.cabin, stay.value.checkIn, stay.value.checkOut, form.guests);
  if (problem) return goTo(problem === "tooManyGuests" || problem === "guestsMissing" ? 2 : 1, errorText(problem));
  if (!form.accept) return showErrors({ terms: "terms" });

  sending.value = true;
  notice.value = "";
  try {
    const id = await createBooking(fs, db, {
      cabin: props.cabin,
      checkIn: stay.value.checkIn,
      checkOut: stay.value.checkOut,
      guests: form.guests,
      contact: contact.value,
      lang: props.lang,
      termsAccepted: true,
    });
    forgetWeeks(); // the listings page must not show these nights as free from its cache
    await router.replace(statusLocation(props.lang, id)); // Back goes to the cabin, not to a sent form
  } catch (err) {
    if (!(err instanceof BookingError)) {
      console.error(err);
      notice.value = errorText("generic");
    } else if (err.code === "contact") {
      await goTo(3);
      await showErrors(err.fields);
    } else if (err.code === "unavailable") {
      calendar.value?.reload(); // also clears the dates
      await goTo(1, errorText(err.code));
    } else {
      notice.value = errorText(err.code);
      if (err.code === "changed") {
        form.accept = false; // new price or terms: the guest accepts them again
        emit("stale");
      }
    }
    if (notice.value && body.value) body.value.scrollTop = 0;
  } finally {
    sending.value = false;
  }
}

const loadStates = async (from: number, to: number) => nightStates(await loadWeeks(fs, db, props.cabin.slug, from, to), from, to);
</script>

<template>
  <dialog ref="dialog" class="book" aria-labelledby="book-title" @close="emit('close')" @click="onBackdrop">
    <form class="book__card" novalidate @submit.prevent="next">
      <header class="book__head">
        <div class="book__top">
          <h2 id="book-title" class="book__title">{{ name }}</h2>
          <button type="button" class="book__close" :aria-label="b.close" @click="emit('close')">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
          </button>
        </div>
        <ol class="book__steps" :aria-label="b.progress">
          <li v-for="(label, i) in labels" :key="i" :class="{ 'is-done': i + 1 < step, 'is-current': i + 1 === step }">
            <button type="button" :disabled="!reachable(i + 1) || sending" :aria-current="i + 1 === step ? 'step' : undefined" @click="goTo(i + 1)">{{ label }}</button>
          </li>
        </ol>
      </header>

      <div ref="body" class="book__body">
        <p v-if="notice" class="book__notice" role="alert">{{ notice }}</p>

        <section v-show="step === 1" data-step="1" class="book__step">
          <h3 class="book__heading" tabindex="-1">{{ b.dates.title }}</h3>
          <p class="book__lead">{{ b.dates.text }} {{ t.minNights(minNights) }}.</p>
          <ClientOnly>
            <AvailabilityCalendar ref="calendar" bare :months="narrow ? 1 : 2" :lang="lang" :load-states="loadStates" :min-nights="minNights" :max-nights="MAX_NIGHTS" :initial="initial" @change="onStay" @picked="onPicked" @restored="onRestored" />
          </ClientOnly>
        </section>

        <section v-show="step === 2" data-step="2" class="book__step">
          <h3 class="book__heading" tabindex="-1">{{ b.guests.title }}</h3>
          <p class="book__lead">{{ b.guests.room(maxGuests) }}</p>
          <div class="book__counter" role="group" :aria-label="f.guests">
            <button type="button" :aria-label="b.guests.fewer" :disabled="form.guests <= 1" @click="form.guests--">−</button>
            <output aria-live="polite"><strong>{{ form.guests }}</strong> {{ b.guests.unit(form.guests) }}</output>
            <button type="button" :aria-label="b.guests.more" :disabled="form.guests >= maxGuests" @click="form.guests++">+</button>
          </div>
          <div class="field">
            <label for="f-message">{{ f.message }}</label>
            <textarea id="f-message" v-model="form.message" rows="3" :maxlength="LIMITS.message" :placeholder="b.guests.messageHint" :aria-invalid="errors.message ? 'true' : undefined" :aria-describedby="errors.message ? 'err-message' : undefined" />
            <p v-if="errors.message" id="err-message" class="field__error">{{ errorText(errors.message) }}</p>
          </div>
        </section>

        <section v-show="step === 3" data-step="3" class="book__step">
          <h3 class="book__heading" tabindex="-1">{{ b.contact.title }}</h3>
          <p class="book__lead">{{ b.contact.text }}</p>
          <div class="field">
            <label for="f-name">{{ f.name }}</label>
            <input id="f-name" v-model="form.name" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="next" required :maxlength="LIMITS.name" :aria-invalid="errors.name ? 'true' : undefined" :aria-describedby="errors.name ? 'err-name' : undefined">
            <p v-if="errors.name" id="err-name" class="field__error">{{ errorText(errors.name) }}</p>
          </div>
          <div class="field">
            <label for="f-email">{{ f.email }}</label>
            <input id="f-email" v-model="form.email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" enterkeyhint="next" required :maxlength="LIMITS.email" :aria-invalid="errors.email ? 'true' : undefined" :aria-describedby="errors.email ? 'err-email' : undefined">
            <p v-if="errors.email" id="err-email" class="field__error">{{ errorText(errors.email) }}</p>
          </div>
          <div class="field">
            <label for="f-phone">{{ f.phone }}</label>
            <input id="f-phone" v-model="form.phone" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="next" :maxlength="LIMITS.phone" :aria-invalid="errors.phone ? 'true' : undefined" :aria-describedby="errors.phone ? 'err-phone' : undefined">
            <p v-if="errors.phone" id="err-phone" class="field__error">{{ errorText(errors.phone) }}</p>
          </div>
          <p class="form-note">{{ f.privacy }} <RouterLink :to="{ name: routeName('privacy', lang) }" target="_blank">{{ f.privacyLink }}</RouterLink>.</p>
        </section>

        <section v-show="step === 4" data-step="4" class="book__step">
          <h3 class="book__heading" tabindex="-1">{{ b.review.title }}</h3>
          <p class="book__lead">{{ b.review.text }}</p>
          <dl class="book__review">
            <div><dt>{{ f.fieldLabels.dates }}</dt><dd>{{ range }}</dd><dd><button type="button" :aria-label="b.review.changeWhat(f.fieldLabels.dates)" @click="goTo(1)">{{ b.review.change }}</button></dd></div>
            <div><dt>{{ b.review.guests }}</dt><dd>{{ form.guests }} {{ b.guests.unit(form.guests) }}</dd><dd><button type="button" :aria-label="b.review.changeWhat(b.review.guests)" @click="goTo(2)">{{ b.review.change }}</button></dd></div>
            <div><dt>{{ b.review.contact }}</dt><dd>{{ form.name }}<br>{{ form.email }}<template v-if="form.phone"><br>{{ form.phone }}</template></dd><dd><button type="button" :aria-label="b.review.changeWhat(b.review.contact)" @click="goTo(3)">{{ b.review.change }}</button></dd></div>
          </dl>
          <BookingPrice :cabin="cabin" :lang="lang" :quote="q" />
          <TermsSection id="vilkar-booking" :terms="cabin.terms" :lang="lang" />
          <div class="field field--check">
            <input id="f-terms" v-model="form.accept" type="checkbox" required :aria-invalid="errors.terms ? 'true' : undefined" :aria-describedby="errors.terms ? 'err-terms' : undefined">
            <label for="f-terms">{{ f.termsAccept(cabin.terms?.version || 1) }}</label>
            <p v-if="errors.terms" id="err-terms" class="field__error">{{ errorText('terms') }}</p>
          </div>
        </section>
      </div>

      <footer :class="['book__foot', { 'is-last': step === 4 }]">
        <p class="book__sum" aria-live="polite">
          <template v-if="q"><strong>{{ nok(q.total) }}</strong><span>{{ t.cabinPage.totalFor(q.nights) }}</span></template>
          <template v-else><strong>{{ nok(cabin.priceNight as number) }}</strong><span>{{ t.perNight }}</span></template>
        </p>
        <button v-if="step > 1" type="button" class="button button--ghost" :disabled="sending" @click="goTo(step - 1)">{{ b.back }}</button>
        <button class="button" type="submit" :disabled="sending" :aria-busy="sending ? 'true' : undefined">{{ step < 4 ? b.next : sending ? f.sending : b.send }}</button>
      </footer>
    </form>
  </dialog>
</template>
