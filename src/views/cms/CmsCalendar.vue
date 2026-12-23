<script setup lang="ts">
/*
 * Owner's calendar: see bookings and block or open nights. Only free nights
 * can be blocked and only the owner's own blocks can be opened; guest
 * bookings change through the booking itself (src/lib/bookings.ts).
 */
import { computed, onMounted, ref, shallowRef } from "vue";
import { loadWeeks, setBlockedNights } from "../../lib/bookings.ts";
import { slotKey, slotState, todayOslo, weekOf, type NightState } from "../../lib/core.ts";
import { db, fs } from "../../lib/firebase.ts";
import { formatDay } from "../../lib/i18n.ts";
import type { WeekDoc } from "../../lib/types.ts";
import { attempt, errorText, notify } from "../../cms/toast.ts";

const props = defineProps<{ slug: string }>();
const DAY_MS = 86400000;
const today = todayOslo();
const now = new Date();
const first = now.getUTCFullYear() * 12 + now.getUTCMonth();
const view = ref(first);
const weeks = shallowRef(new Map<number, WeekDoc | null>());
const selected = ref(new Set<number>());
const busy = ref(false);
const loadError = ref("");

const monthStart = (index: number) => Date.UTC(Math.floor(index / 12), index % 12, 1) / DAY_MS;
const range = computed(() => [monthStart(view.value), monthStart(view.value + 3)] as const);

async function load() {
  loadError.value = "";
  try {
    weeks.value = await loadWeeks(fs, db, props.slug, range.value[0], range.value[1]);
  } catch (err) {
    loadError.value = errorText(err);
  }
}
onMounted(load);

function night(d: number): { state: NightState; booking: string | null } {
  const slot = weeks.value.get(weekOf(d))?.slots?.[slotKey(d)];
  const state = slotState(slot);
  return { state, booking: state === "pending" || state === "confirmed" ? slot!.b : null };
}
const LABEL: Record<NightState, string> = { free: "ledig", pending: "forespørsel", confirmed: "bekreftet", blocked: "blokkert av deg" };

const months = computed(() =>
  [0, 1, 2].map((o) => {
    const index = view.value + o;
    const start = monthStart(index);
    const days = monthStart(index + 1) - start;
    const lead = (new Date(start * DAY_MS).getUTCDay() + 6) % 7;
    const cells: (number | null)[] = [...Array(lead).fill(null)];
    for (let i = 0; i < days; i++) cells.push(start + i);
    while (cells.length % 7) cells.push(null);
    const rows: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    const caption = new Intl.DateTimeFormat("nb-NO", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(start * DAY_MS));
    return { index, caption, rows };
  }),
);

function toggle(d: number) {
  const s = new Set(selected.value);
  if (s.has(d)) s.delete(d);
  else s.add(d);
  selected.value = s;
}
const selectedList = computed(() => [...selected.value].sort((a, b) => a - b));
const canBlock = computed(() => selectedList.value.some((d) => night(d).state === "free"));
const canOpen = computed(() => selectedList.value.some((d) => night(d).state === "blocked"));

async function apply(blocked: boolean) {
  busy.value = true;
  const n = await attempt(() => setBlockedNights(fs, db, props.slug, selectedList.value, blocked), null);
  busy.value = false;
  if (n === undefined) return;
  selected.value = new Set();
  await load();
  notify(blocked ? `${n} ${n === 1 ? "natt" : "netter"} blokkert.` : `${n} ${n === 1 ? "natt" : "netter"} åpnet.`);
}

function shift(n: number) {
  const next = view.value + n;
  if (next < first || next > first + 24) return;
  view.value = next;
  selected.value = new Set();
  load();
}
const label = (d: number) => {
  const n = night(d);
  return `${formatDay(d, "nb", { weekday: "long", day: "numeric", month: "long" })}: ${LABEL[n.state]}${selected.value.has(d) ? ", valgt" : ""}`;
};
</script>

<template>
  <section class="cms-card" aria-labelledby="cal-title">
    <h2 id="cal-title" class="cms-card__title">Kalender</h2>
    <p>Velg netter og blokker dem når hytta ikke skal kunne bookes (egen bruk, vedlikehold). Netter med forespørsler og bookinger endrer du fra bookingen.</p>
    <div class="cms-cal__bar">
      <button class="cms-button cms-button--ghost cms-button--small" type="button" :disabled="view <= first" @click="shift(-1)">‹ Forrige</button>
      <button class="cms-button cms-button--ghost cms-button--small" type="button" :disabled="view >= first + 24" @click="shift(1)">Neste ›</button>
    </div>
    <p v-if="loadError" class="cms-notice" role="alert">{{ loadError }}</p>
    <div class="cms-cal">
      <table v-for="m in months" :key="m.index" class="cms-cal__month">
        <caption>{{ m.caption }}</caption>
        <thead><tr><th v-for="w in ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn']" :key="w" scope="col">{{ w }}</th></tr></thead>
        <tbody>
          <tr v-for="(row, ri) in m.rows" :key="ri">
            <td v-for="(d, di) in row" :key="di">
              <template v-if="d !== null">
                <RouterLink v-if="night(d).booking" :class="['cms-cal__day', `is-${night(d).state}`]" :to="`/cms/booking/${night(d).booking}`" :aria-label="label(d)">
                  {{ new Date(d * DAY_MS).getUTCDate() }}
                </RouterLink>
                <button
                  v-else
                  type="button"
                  :class="['cms-cal__day', `is-${night(d).state}`, { 'is-selected': selected.has(d), 'is-past': d < today }]"
                  :aria-pressed="selected.has(d) ? 'true' : 'false'"
                  :aria-label="label(d)"
                  :disabled="d < today"
                  @click="toggle(d)"
                >
                  {{ new Date(d * DAY_MS).getUTCDate() }}
                </button>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <ul class="cms-cal__legend" aria-hidden="true">
      <li class="is-free">Ledig</li>
      <li class="is-pending">Forespørsel</li>
      <li class="is-confirmed">Bekreftet</li>
      <li class="is-blocked">Blokkert</li>
      <li class="is-selected">Valgt</li>
    </ul>
    <div class="cms-actions" role="group" aria-label="Valgte netter">
      <span class="muted" role="status">{{ selectedList.length }} {{ selectedList.length === 1 ? "natt" : "netter" }} valgt</span>
      <button class="cms-button cms-button--small" type="button" :disabled="busy || !canBlock" @click="apply(true)">Blokker valgte</button>
      <button class="cms-button cms-button--ghost cms-button--small" type="button" :disabled="busy || !canOpen" @click="apply(false)">Åpne valgte</button>
      <button class="cms-button cms-button--ghost cms-button--small" type="button" :disabled="!selectedList.length" @click="selected = new Set()">Fjern valg</button>
    </div>
  </section>
</template>
