/*
 * Browsing the catalogue: filters <-> URL query, accent-insensitive
 * search, sorting, and the deterministic picks for the front page.
 * Pure functions, no DOM, so it is safe during prerender.
 */
import { CATEGORIES, REGIONS, isCategoryKey, isRegionKey, categoryOf, regionOf, type CategoryKey, type RegionKey } from "./catalog.ts";
import type { CabinSummary } from "./data.ts";
import type { Lang } from "./types.ts";

export type SortKey = "name" | "price" | "priceDesc" | "size";

export interface Filters {
  category: CategoryKey | "";
  region: RegionKey | "";
  /** Minimum number of beds, 0 = any. */
  guests: number;
  /** Max price per night in NOK, 0 = no limit. */
  maxPrice: number;
  q: string;
  sort: SortKey;
}

export const EMPTY_FILTERS: Filters = { category: "", region: "", guests: 0, maxPrice: 0, q: "", sort: "name" };

export const GUEST_STEPS = [2, 3, 4, 5, 6, 8, 10, 12];
export const PRICE_STEPS = [1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500];
export const SORT_KEYS: SortKey[] = ["name", "price", "priceDesc", "size"];

/** URL parameter names per language. Category and region values are the catalogue keys. */
const PARAMS = {
  nb: { category: "kategori", region: "region", guests: "gjester", max: "maks", q: "q", sort: "sorter" },
  en: { category: "category", region: "region", guests: "guests", max: "max", q: "q", sort: "sort" },
} as const;

const SORT_TOKENS: Record<Lang, Record<SortKey, string>> = {
  nb: { name: "navn", price: "pris", priceDesc: "pris-ned", size: "storrelse" },
  en: { name: "name", price: "price", priceDesc: "price-desc", size: "size" },
};

type RawQuery = Record<string, unknown>;

const first = (v: unknown): string => {
  const x = Array.isArray(v) ? v[0] : v;
  return typeof x === "string" ? x : "";
};

const wholeNumber = (v: unknown, max: number): number => {
  const n = Number.parseInt(first(v), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};

export function parseQuery(query: RawQuery, lang: Lang): Filters {
  const p = PARAMS[lang];
  const category = first(query[p.category]);
  const region = first(query[p.region]);
  const sortToken = first(query[p.sort]);
  const sort = SORT_KEYS.find((k) => SORT_TOKENS[lang][k] === sortToken) || "name";
  return {
    category: isCategoryKey(category) ? category : "",
    region: isRegionKey(region) ? region : "",
    guests: wholeNumber(query[p.guests], 40),
    maxPrice: wholeNumber(query[p.max], 1_000_000),
    q: first(query[p.q]).slice(0, 80),
    sort,
  };
}

/** Query object for a filter set; defaults are left out so URLs stay short. */
export function toQuery(f: Partial<Filters>, lang: Lang): Record<string, string> {
  const p = PARAMS[lang];
  const out: Record<string, string> = {};
  if (f.category) out[p.category] = f.category;
  if (f.region) out[p.region] = f.region;
  if (f.guests) out[p.guests] = String(f.guests);
  if (f.maxPrice) out[p.max] = String(f.maxPrice);
  if (f.q && f.q.trim()) out[p.q] = f.q.trim();
  if (f.sort && f.sort !== "name") out[p.sort] = SORT_TOKENS[lang][f.sort];
  return out;
}

/** Carry a filter query over to the other language's page (the twin in the language switch). */
export const translateQuery = (query: RawQuery, from: Lang, to: Lang) => toQuery(parseQuery(query, from), to);

export const isFiltered = (f: Filters) => Boolean(f.category || f.region || f.guests || f.maxPrice || f.q.trim());

/** Lower-case, accents and Norwegian letters folded, so "ålesund" finds "Alesund" and "bat" finds "båt". */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "a")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

/** One searchable string per cabin: name, place and summary in both languages, plus area and category. */
export function buildIndex(cabins: CabinSummary[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const c of cabins) {
    const region = regionOf(c.region);
    const category = categoryOf(c.category);
    index.set(
      c.slug,
      fold(
        [c.name.nb, c.name.en, c.location.nb, c.location.en, c.summary.nb, c.summary.en, region?.name.nb, region?.name.en, category?.name.nb, category?.name.en]
          .filter(Boolean)
          .join(" "),
      ),
    );
  }
  return index;
}

const byName = (lang: Lang) => (a: CabinSummary, b: CabinSummary) => (a.name[lang] || a.name.nb).localeCompare(b.name[lang] || b.name.nb, lang);

export function applyFilters(cabins: CabinSummary[], f: Filters, lang: Lang, index: Map<string, string>): CabinSummary[] {
  const terms = fold(f.q).split(/\s+/).filter(Boolean);
  const list = cabins.filter((c) => {
    if (f.category && c.category !== f.category) return false;
    if (f.region && c.region !== f.region) return false;
    if (f.guests && !(c.sleeps && c.sleeps >= f.guests)) return false;
    if (f.maxPrice && !(Number.isInteger(c.priceNight) && (c.priceNight as number) <= f.maxPrice)) return false;
    if (terms.length) {
      const hay = index.get(c.slug) || "";
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
  const name = byName(lang);
  const price = (c: CabinSummary) => (Number.isInteger(c.priceNight) ? (c.priceNight as number) : Number.POSITIVE_INFINITY);
  const size = (c: CabinSummary) => c.areaM2 || (c.sleeps ? c.sleeps * 10 : 0);
  const cmp: Record<SortKey, (a: CabinSummary, b: CabinSummary) => number> = {
    name,
    price: (a, b) => price(a) - price(b) || name(a, b),
    priceDesc: (a, b) => (price(b) === Infinity ? -1 : price(a) === Infinity ? 1 : price(b) - price(a)) || name(a, b),
    size: (a, b) => size(b) - size(a) || name(a, b),
  };
  return list.sort(cmp[f.sort]);
}

// ----- front page picks --------------------------------------------------------

/** Small stable hash so "random" picks never change between builds. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * One representative cabin per category: deterministic, preferring cabins that
 * have a place on the map, and areas not used by an earlier category.
 */
export function representatives(cabins: CabinSummary[]): Map<CategoryKey, CabinSummary> {
  const usedRegions = new Set<string>();
  const out = new Map<CategoryKey, CabinSummary>();
  for (const cat of CATEGORIES) {
    const pool = cabins.filter((c) => c.category === cat.key).sort((a, b) => hash(a.slug) - hash(b.slug));
    const pick = pool.find((c) => c.region && !usedRegions.has(c.region)) || pool[0];
    if (pick) {
      out.set(cat.key, pick);
      if (pick.region) usedRegions.add(pick.region);
    }
  }
  return out;
}

const FEATURED_ORDER: CategoryKey[] = ["coast", "mountain", "lake", "modern", "forest", "farm", "wilderness"];

/** Six cabins for "Selected cabins": one per category in a fixed mix, topped up if a category is empty. */
export function featured(cabins: CabinSummary[], count = 6): CabinSummary[] {
  const reps = representatives(cabins);
  const picks = FEATURED_ORDER.map((k) => reps.get(k)).filter((c): c is CabinSummary => Boolean(c)).slice(0, count);
  if (picks.length < count) {
    const have = new Set(picks.map((c) => c.slug));
    const rest = cabins.filter((c) => !have.has(c.slug)).sort((a, b) => hash(a.slug) - hash(b.slug));
    picks.push(...rest.slice(0, count - picks.length));
  }
  return picks;
}

export function countBy<K extends string>(cabins: CabinSummary[], key: "category" | "region"): Map<K, number> {
  const out = new Map<K, number>();
  for (const c of cabins) {
    const k = c[key] as K | "";
    if (k) out.set(k, (out.get(k) || 0) + 1);
  }
  return out;
}

export const regionKeys = REGIONS.map((r) => r.key);
