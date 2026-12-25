<script setup lang="ts">
/*
 * Availability calendar with stay selection (public cabin page).
 *
 * Accessibility: each month is a table of real buttons. One day button is
 * in the tab order at a time (roving tabindex); arrow keys move by day and
 * week, Home/End to the week's start/end, PageUp/PageDown by month. Each
 * button's label says the full date and whether that night is free; a
 * polite live region announces what was picked. Busy and past days stay
 * focusable (aria-disabled) so keyboard users can move through them.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { MAX_NIGHTS, todayOslo, weekOf, weekStart, type NightState } from "../lib/core.ts";
import { formatDay, strings } from "../lib/i18n.ts";
import type { Lang } from "../lib/types.ts";

const props = withDefaults(
  defineProps<{
    lang: Lang;
    /** Night states for [from, to). */
    loadStates: (from: number, to: number) => Promise<Map<number, NightState>>;
    monthsAhead?: number;
    /** The cabin's shortest stay; shorter departures can't be picked. */
    minNights?: number;
    maxNights?: number;
    /** A stay from the URL: used only if it is valid and free. */
    initial?: { checkIn: number; checkOut: number } | null;
    /** Shown under the selected stay, e.g. "Totalt 4 950 kr". */
    totalText?: string;
    /** How many months are shown at once. */
    months?: 1 | 2;
    /** Without the summary box: the booking card shows the stay itself. */
    bare?: boolean;
  }>(),
  { monthsAhead: 18, minNights: 1, maxNights: MAX_NIGHTS, initial: null, totalText: "", months: 2, bare: false },
);
const emit = defineEmits<{ change: [sel: { checkIn: number | null; checkOut: number | null }]; /** The guest chose a departure day. */ picked: []; /** The stay from the URL was free and is now selected. */ restored: [] }>();

const DAY_MS = 86400000;
const monthStart = (y: number, m: number) => Date.UTC(y, m, 1) / DAY_MS;
const ymOf = (day: number): [number, number] => {
  const d = new Date(day * DAY_MS);
  return [d.getUTCFullYear(), d.getUTCMonth()];
};
const weekdayIndex = (day: number) => (new Date(day * DAY_MS).getUTCDay() + 6) % 7; // Monday = 0

const t = computed(() => strings[props.lang].calendar);
// Norwegian "today" (the bookings' rules use it); refreshed when the tab comes back.
const today = ref(todayOslo());
const [ty, tm] = ymOf(today.value);
const firstIndex = ty * 12 + tm;
const lastIndex = firstIndex + props.monthsAhead;

const viewIndex = ref(firstIndex); // first visible month, as year*12+month
const focusDay = ref(today.value);
const checkIn = ref<number | null>(null);
const checkOut = ref<number | null>(null);
const states = shallowRef(new Map<number, NightState>());
const live = ref(t.value.pickCheckIn);
/** The same message as `live`, shown on screen when a day was refused (busy nights in range, minimum stay, cap). */
const reason = ref("");
const loadFailed = ref(false);
const root = ref<HTMLElement | null>(null);

const fmt = (d: number) => formatDay(d, props.lang, { weekday: "long", day: "numeric", month: "long" });
const isFree = (d: number) => states.value.get(d) === "free";
const rangeFree = (a: number, b: number) => {
  for (let d = a; d < b; d++) if (!isFree(d)) return false;
  return true;
};
const stateOf = (d: number) => (d < today.value ? "past" : (states.value.get(d) ?? "loading"));

/** While choosing the departure: why this later day can't be the departure, or null. */
function departureProblem(d: number): "busy" | "min" | "max" | null {
  if (checkIn.value === null || checkOut.value !== null || d <= checkIn.value) return null;
  if (!rangeFree(checkIn.value, d)) return "busy";
  if (d - checkIn.value < props.minNights) return "min";
  if (d - checkIn.value > props.maxNights) return "max";
  return null;
}
const choosingDeparture = (d: number) => checkIn.value !== null && checkOut.value === null && d > checkIn.value;

/** Can this day be clicked now? As check-out, the day itself may be busy. */
function selectable(d: number) {
  if (d < today.value) return false;
  if (choosingDeparture(d)) return departureProblem(d) === null;
  return isFree(d);
}

function label(d: number) {
  const s = stateOf(d);
  const problem = departureProblem(d);
  return [
    fmt(d),
    s === "past" ? t.value.past : s === "free" ? t.value.free : s === "loading" ? "" : t.value.busy,
    choosingDeparture(d) && problem === null && s !== "free" ? t.value.checkoutOk : "",
    problem === "min" ? t.value.minStayDay(props.minNights) : problem === "max" ? t.value.maxStayDay(props.maxNights) : "",
    d === checkIn.value ? t.value.checkIn : "",
    d === checkOut.value ? t.value.checkOut : "",
  ]
    .filter(Boolean)
    .join(", ");
}

const shownMonths = computed(() =>
  Array.from({ length: props.months }, (_, i) => i).map((offset) => {
    const index = viewIndex.value + offset;
    const y = Math.floor(index / 12);
    const m = index % 12;
    const first = monthStart(y, m);
    const days = monthStart(y, m + 1) - first;
    const cells: (number | null)[] = [...Array(weekdayIndex(first)).fill(null)];
    for (let i = 0; i < days; i++) cells.push(first + i);
    while (cells.length % 7) cells.push(null);
    const weeks: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    const caption = new Intl.DateTimeFormat(strings[props.lang].locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(first * DAY_MS));
    return { key: index, caption, weeks };
  }),
);

function dayClass(d: number) {
  const s = stateOf(d);
  const inStay = checkIn.value !== null && checkOut.value !== null && d >= checkIn.value && d < checkOut.value;
  const problem = departureProblem(d);
  return [
    "calendar__day",
    `is-${s === "free" || s === "past" || s === "loading" ? s : "busy"}`,
    { "is-in-stay": inStay, "is-check-in": d === checkIn.value, "is-check-out": d === checkOut.value, "is-today": d === today.value, "is-short": problem === "min" || problem === "max", "is-departure-ok": choosingDeparture(d) && problem === null },
  ];
}

const summary = computed(() => {
  if (checkIn.value !== null && checkOut.value !== null) return t.value.pickedStay(fmt(checkIn.value), fmt(checkOut.value), checkOut.value - checkIn.value);
  if (checkIn.value !== null) return t.value.pickedCheckIn(fmt(checkIn.value));
  return t.value.none;
});

/** Load night states for [from, to) unless already known. */
async function loadRange(from: number, to: number) {
  let missing = false;
  for (let d = from; d < to && !missing; d++) if (!states.value.has(d)) missing = true;
  if (!missing) return;
  try {
    const fresh = await props.loadStates(weekStart(weekOf(from)), to);
    const next = new Map(states.value);
    for (const [d, s] of fresh) next.set(d, s);
    states.value = next;
    loadFailed.value = false;
  } catch (err) {
    console.error(err);
    loadFailed.value = true;
  }
}

const ensureLoaded = () =>
  loadRange(monthStart(Math.floor(viewIndex.value / 12), viewIndex.value % 12), monthStart(Math.floor(viewIndex.value / 12), (viewIndex.value % 12) + 2));

async function focusCurrent() {
  await nextTick();
  root.value?.querySelector<HTMLButtonElement>(`[data-day="${focusDay.value}"]`)?.focus();
}

function shift(n: number) {
  const target = viewIndex.value + n;
  if (target < firstIndex || target + props.months - 1 > lastIndex) return;
  viewIndex.value = target;
  const from = monthStart(Math.floor(target / 12), target % 12);
  const to = monthStart(Math.floor(target / 12), (target % 12) + props.months);
  if (focusDay.value < from || focusDay.value >= to) focusDay.value = Math.max(from, today.value);
  ensureLoaded();
}

function moveFocus(d: number) {
  const max = monthStart(Math.floor(lastIndex / 12), (lastIndex % 12) + 1) - 1;
  focusDay.value = Math.min(max, Math.max(today.value, d));
  const [y, m] = ymOf(focusDay.value);
  const index = y * 12 + m;
  if (index < viewIndex.value) viewIndex.value = index;
  else if (index > viewIndex.value + props.months - 1) viewIndex.value = index - props.months + 1;
  ensureLoaded();
  focusCurrent();
}

function onKey(e: KeyboardEvent, d: number) {
  const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  if (e.key in step) moveFocus(d + step[e.key]);
  else if (e.key === "Home") moveFocus(d - weekdayIndex(d));
  else if (e.key === "End") moveFocus(d + 6 - weekdayIndex(d));
  else if (e.key === "PageUp" || e.key === "PageDown") {
    const dt = new Date(d * DAY_MS);
    const target = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + (e.key === "PageUp" ? -1 : 1), 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    moveFocus(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(dt.getUTCDate(), lastDay)) / DAY_MS);
  } else return;
  e.preventDefault();
}

function pick(d: number) {
  focusDay.value = d;
  if (!selectable(d)) {
    // Picking the departure: keep the arrival and say why this day won't do.
    const problem = departureProblem(d);
    if (problem === "busy") live.value = t.value.notFree;
    else if (problem === "min") live.value = t.value.minStayLive(props.minNights);
    else if (problem === "max") live.value = t.value.maxStayLive(props.maxNights);
    else if (d >= today.value) live.value = t.value.busyPick;
    else return;
    reason.value = live.value;
    return;
  }
  reason.value = "";
  if (choosingDeparture(d)) {
    checkOut.value = d;
    live.value = t.value.pickedStay(fmt(checkIn.value!), fmt(d), d - checkIn.value!);
  } else {
    checkIn.value = d;
    checkOut.value = null;
    live.value = t.value.pickedCheckIn(fmt(d));
  }
  emit("change", { checkIn: checkIn.value, checkOut: checkOut.value });
  if (checkOut.value !== null) emit("picked");
}

function clear() {
  checkIn.value = null;
  checkOut.value = null;
  live.value = t.value.pickCheckIn;
  reason.value = "";
  emit("change", { checkIn: null, checkOut: null });
  focusCurrent();
}

/** Forget loaded availability (after a failed booking) and reload. */
function reload() {
  states.value = new Map();
  reason.value = "";
  checkIn.value = null;
  checkOut.value = null;
  emit("change", { checkIn: null, checkOut: null });
  ensureLoaded();
}
defineExpose({ reload });

/** Use a stay from the URL if it is valid and every night is free; otherwise ignore it quietly. */
async function applyInitial() {
  const s = props.initial;
  if (!s) return;
  const nights = s.checkOut - s.checkIn;
  if (s.checkIn < today.value || nights < props.minNights || nights > props.maxNights) return;
  const [y, m] = ymOf(s.checkIn);
  const index = y * 12 + m;
  if (index < firstIndex || index >= lastIndex) return;
  await loadRange(s.checkIn, s.checkOut);
  if (!rangeFree(s.checkIn, s.checkOut)) return;
  viewIndex.value = Math.min(index, lastIndex - 1);
  focusDay.value = s.checkIn;
  checkIn.value = s.checkIn;
  checkOut.value = s.checkOut;
  live.value = t.value.pickedStay(fmt(s.checkIn), fmt(s.checkOut), nights);
  emit("change", { checkIn: s.checkIn, checkOut: s.checkOut });
  emit("restored");
  ensureLoaded();
}

function refreshToday() {
  if (document.visibilityState === "hidden") return;
  const now = todayOslo();
  if (now !== today.value) today.value = now;
}

onMounted(async () => {
  document.addEventListener("visibilitychange", refreshToday);
  await ensureLoaded();
  await applyInitial();
});
onBeforeUnmount(() => document.removeEventListener("visibilitychange", refreshToday));
</script>

<template>
  <div id="calendar" ref="root" :class="['calendar', { 'calendar--single': months === 1 }]">
    <div class="calendar__bar">
      <button type="button" class="calendar__nav" :aria-label="t.prev" :disabled="viewIndex <= firstIndex" @click="shift(-1)">‹</button>
      <button type="button" class="calendar__nav" :aria-label="t.next" :disabled="viewIndex + months - 1 >= lastIndex" @click="shift(1)">›</button>
    </div>
    <p v-if="loadFailed" class="notice notice--error" role="alert">
      {{ strings[lang].loadError }}
      <button type="button" class="button button--ghost button--small" @click="ensureLoaded">{{ strings[lang].retry }}</button>
    </p>
    <div class="calendar__months">
      <table v-for="month in shownMonths" :key="month.key" class="calendar__month">
        <caption>{{ month.caption }}</caption>
        <thead>
          <tr><th v-for="w in t.weekdays" :key="w" scope="col" :abbr="w">{{ w }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(week, wi) in month.weeks" :key="wi">
            <td v-for="(d, di) in week" :key="di" :class="{ calendar__empty: d === null }">
              <button
                v-if="d !== null"
                type="button"
                :class="dayClass(d)"
                :aria-label="label(d)"
                :aria-pressed="d === checkIn || d === checkOut ? 'true' : 'false'"
                :aria-disabled="selectable(d) ? undefined : 'true'"
                :tabindex="d === focusDay ? 0 : -1"
                :data-day="d"
                @click="pick(d)"
                @keydown="onKey($event, d)"
              >
                {{ new Date(d * DAY_MS).getUTCDate() }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <ul class="calendar__legend" aria-hidden="true">
      <li class="is-free">{{ t.legendFree }}</li>
      <li class="is-busy">{{ t.legendBusy }}</li>
      <li class="is-selected">{{ t.legendSelected }}</li>
      <li class="is-short">{{ t.legendShort }}</li>
    </ul>
    <p v-if="bare && reason" class="calendar__reason">{{ reason }}</p>
    <div v-if="!bare" class="calendar__selection">
      <p class="calendar__label">{{ t.selected }}</p>
      <p class="calendar__summary">{{ summary }}</p>
      <p v-if="totalText && checkOut !== null" class="calendar__total">{{ totalText }}</p>
      <p v-if="reason" class="calendar__reason">{{ reason }}</p>
      <button v-if="checkIn !== null" type="button" class="button button--ghost button--small" @click="clear">{{ t.clear }}</button>
    </div>
    <p class="calendar__live" aria-live="polite">{{ live }}</p>
  </div>
</template>
