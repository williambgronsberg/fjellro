/*
 * "Which cabins are free from arrival to departure?", answered in the browser.
 *
 * Availability is public and stored as one document per cabin per week
 * (availability/{cabinId}_{week}). One range query on `week` returns every
 * cabin's documents for the weeks a stay touches; a cabin with no document
 * in a week is free all week. Weeks are cached for a few minutes, so moving
 * the dates a few days, or changing guests / price / sort, costs no reads.
 * No listeners (they would re-read). The result is advisory: the booking
 * itself re-checks atomically.
 */
import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from "vue";
import { collection, getDocs, query, where } from "firebase/firestore/lite";
import { MAX_NIGHTS, dateOfDay, dayFromIso, minNightsOf, quote, stayIsFree, todayOslo, weeksForStay, type Quote } from "./core.ts";
import { db } from "./firebase.ts";
import type { CabinSummary } from "./data.ts";
import type { Lang, WeekDoc } from "./types.ts";

/** Today as a day number in Europe/Oslo. */
export const todayForStay = (): number => todayOslo();

export type DateState =
  | { kind: "none" }
  | { kind: "partial"; missing: "arrival" | "departure" }
  | { kind: "invalid"; reason: "order" | "past" | "tooLong" }
  | { kind: "ok"; arrival: number; departure: number; nights: number };

/** Judge the two ISO strings of the URL. */
export function dateState(arrivalIso: string, departureIso: string, today = todayForStay()): DateState {
  const a = dayFromIso(arrivalIso);
  const d = dayFromIso(departureIso);
  if (a === null && d === null) return { kind: "none" };
  if (a === null) return { kind: "partial", missing: "arrival" };
  if (d === null) return a < today ? { kind: "invalid", reason: "past" } : { kind: "partial", missing: "departure" };
  if (a < today) return { kind: "invalid", reason: "past" };
  if (d <= a) return { kind: "invalid", reason: "order" };
  if (d - a > MAX_NIGHTS) return { kind: "invalid", reason: "tooLong" };
  return { kind: "ok", arrival: a, departure: d, nights: d - a };
}

/** "14. jan." / "14 Jan" for a day number. */
export const formatStayDay = (day: number, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "nb-NO", { day: "numeric", month: "short", timeZone: "UTC" }).format(dateOfDay(day));

/** "14. jan. – 18. jan." from two ISO strings (empty if either is invalid). */
export function formatStayRange(arrivalIso: string, departureIso: string, lang: Lang): string {
  const a = dayFromIso(arrivalIso);
  const d = dayFromIso(departureIso);
  return a === null || d === null ? "" : `${formatStayDay(a, lang)} – ${formatStayDay(d, lang)}`;
}

// ----- week cache ---------------------------------------------------------------

const TTL_MS = 5 * 60 * 1000;
/** week -> { when it was read, cabinId -> document }. Weeks without a document in them are cached too (empty map). */
const weekCache = new Map<number, { at: number; docs: Map<string, WeekDoc> }>();

/** Fetch the weeks that are not cached (or stale) with a single range query. */
async function ensureWeeks(weeks: number[]): Promise<void> {
  const now = Date.now();
  const missing = weeks.filter((w) => {
    const hit = weekCache.get(w);
    return !hit || now - hit.at > TTL_MS;
  });
  if (!missing.length) return;
  const lo = Math.min(...missing);
  const hi = Math.max(...missing);
  const snap = await getDocs(query(collection(db, "availability"), where("week", ">=", lo), where("week", "<=", hi)));
  const fresh = new Map<number, Map<string, WeekDoc>>();
  for (let w = lo; w <= hi; w++) fresh.set(w, new Map());
  for (const d of snap.docs) {
    const data = d.data() as WeekDoc;
    fresh.get(data.week)?.set(data.cabinId, data);
  }
  const at = Date.now();
  for (const [w, docs] of fresh) weekCache.set(w, { at, docs });
}

/** Drop everything cached (the "try again" button). */
/** Drop the cached weeks (call after a booking is made so the list never shows the cabin as free). */
export const forgetWeeks = () => weekCache.clear();

export interface StayResult {
  nights: number;
  /** Cabins free for the whole stay and open to this length of stay, with the price for the stay. */
  free: Map<string, Quote | null>;
  /** Cabins that are free but need a longer stay than asked for. */
  tooShort: number;
}

/** Which of `cabins` are free for the stay, from the cached weeks. */
export function resolveStay(cabins: CabinSummary[], arrival: number, departure: number): StayResult {
  const weeks = weeksForStay(arrival, departure);
  const free = new Map<string, Quote | null>();
  let tooShort = 0;
  for (const c of cabins) {
    const docs: Record<number, WeekDoc | undefined> = {};
    for (const w of weeks) docs[w] = weekCache.get(w)?.docs.get(c.slug);
    if (!stayIsFree(docs, arrival, departure)) continue;
    if (departure - arrival < minNightsOf(c)) {
      tooShort++;
      continue;
    }
    free.set(c.slug, quote(c, arrival, departure));
  }
  return { nights: departure - arrival, free, tooShort };
}

// ----- the composable ------------------------------------------------------------

export type SearchStatus = "idle" | "loading" | "ready" | "error";

/**
 * Availability for the dates in the URL. `cabins` are the cabins that pass
 * the other filters; `dates` is the judged date state. Only runs in the
 * browser, only when both dates are valid.
 */
export function useStaySearch(dates: Ref<DateState>, cabins: Ref<CabinSummary[]>) {
  const status = ref<SearchStatus>("idle");
  // Bumped when week data arrives, so `result` recomputes.
  const loaded = shallowRef(0);
  let run = 0;

  async function load() {
    const d = dates.value;
    if (d.kind !== "ok") {
      status.value = "idle";
      return;
    }
    const mine = ++run;
    status.value = "loading";
    try {
      await ensureWeeks(weeksForStay(d.arrival, d.departure));
      if (mine !== run) return;
      loaded.value++;
      status.value = "ready";
    } catch (err) {
      if (mine !== run) return;
      console.error(err);
      status.value = "error";
    }
  }

  watch(
    () => (dates.value.kind === "ok" ? `${dates.value.arrival}:${dates.value.departure}` : ""),
    () => void load(),
    { immediate: false },
  );

  const result = computed<StayResult | null>(() => {
    void loaded.value;
    const d = dates.value;
    if (d.kind !== "ok" || status.value !== "ready") return null;
    return resolveStay(cabins.value, d.arrival, d.departure);
  });

  function retry() {
    forgetWeeks();
    void load();
  }
  onBeforeUnmount(() => void run++);

  return { status, result, start: load, retry };
}
