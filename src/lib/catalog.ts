/*
 * The cabin catalogue's fixed vocabulary: categories and regions.
 * Keys are stored on each cabin (cabins/{slug}.category / .region) and
 * checked by firestore.rules, so adding or renaming a key here means
 * updating the matching lists in firestore.rules too.
 */
import type { I18n } from "./types.ts";

export const CATEGORY_KEYS = ["mountain", "coast", "lake", "forest", "farm", "modern", "wilderness"] as const;
export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export const REGION_KEYS = [
  "sorlandet",
  "oslofjord",
  "telemark",
  "hardangervidda",
  "valdres",
  "jotunheimen",
  "rondane",
  "trysil",
  "fjords",
  "sunnmore",
  "trondelag",
  "helgeland",
  "lofoten",
  "lyngen",
  "finnmark",
] as const;
export type RegionKey = (typeof REGION_KEYS)[number];

export interface Category {
  key: CategoryKey;
  /** Plural name, used as a heading and on filter chips. */
  name: I18n;
  /** One short line for the category tiles on the front page. */
  blurb: I18n;
}

export interface Region {
  key: RegionKey;
  name: I18n;
  blurb: I18n;
  /** Rough centre, for the map and for placing demo cabins. */
  lat: number;
  lng: number;
}

export const CATEGORIES: Category[] = [
  {
    key: "mountain",
    name: { nb: "Fjellhytter", en: "Mountain cabins" },
    blurb: { nb: "Over tregrensen, med skiløypa rett utenfor døra.", en: "Above the tree line, with the ski track right outside the door." },
  },
  {
    key: "coast",
    name: { nb: "Sjøhytter og rorbuer", en: "Sea cabins and rorbuer" },
    blurb: { nb: "Ved kaia og havet, med båt, brygge og fiskelykke.", en: "On the quay by the sea, with a boat, a jetty and some luck with the fish." },
  },
  {
    key: "lake",
    name: { nb: "Ved vannet", en: "By the lake" },
    blurb: { nb: "Morgenbad, robåt og stille vann rett nedenfor hytta.", en: "A morning swim, a rowing boat and still water just below the cabin." },
  },
  {
    key: "forest",
    name: { nb: "Skogshytter", en: "Forest cabins" },
    blurb: { nb: "Inne blant granene, med bær, sopp og stier i alle retninger.", en: "Deep among the spruce, with berries, mushrooms and trails in every direction." },
  },
  {
    key: "farm",
    name: { nb: "Setre og stabbur", en: "Summer farms and storehouses" },
    blurb: { nb: "Gamle tømmerhus på setra, med torvtak og historie i veggene.", en: "Old log buildings on the summer farm, with turf roofs and history in the walls." },
  },
  {
    key: "modern",
    name: { nb: "Arkitekttegnet", en: "Architect-designed" },
    blurb: { nb: "Store glassflater, rene linjer og naturen som utsikt.", en: "Large windows, clean lines and the landscape as the view." },
  },
  {
    key: "wilderness",
    name: { nb: "Koier og ødemark", en: "Off-grid and wilderness" },
    blurb: { nb: "Uten strøm og vei. Vedovn, parafinlampe og ingen naboer.", en: "No power, no road. A wood stove, an oil lamp and no neighbours." },
  },
];

export const REGIONS: Region[] = [
  { key: "sorlandet", name: { nb: "Sørlandet", en: "Sørlandet" }, blurb: { nb: "Skjærgård, svaberg og hvite trehus.", en: "Skerries, smooth rocks and white wooden houses." }, lat: 58.2, lng: 8.0 },
  { key: "oslofjord", name: { nb: "Oslofjorden og Nordmarka", en: "Oslofjord and Nordmarka" }, blurb: { nb: "Skog og fjord, en kort tur fra byen.", en: "Forest and fjord, a short trip from the city." }, lat: 59.85, lng: 10.6 },
  { key: "telemark", name: { nb: "Telemark", en: "Telemark" }, blurb: { nb: "Kanaler, stavkirker og Gaustatoppen.", en: "Canals, stave churches and Gaustatoppen." }, lat: 59.5, lng: 8.4 },
  { key: "hardangervidda", name: { nb: "Hardangervidda og Hallingdal", en: "Hardangervidda and Hallingdal" }, blurb: { nb: "Nord-Europas største høyfjellsslette.", en: "The largest mountain plateau in northern Europe." }, lat: 60.4, lng: 7.9 },
  { key: "valdres", name: { nb: "Valdres", en: "Valdres" }, blurb: { nb: "Stølsdrift, fjellvann og Jotunheimen i nord.", en: "Summer farms, mountain lakes and Jotunheimen to the north." }, lat: 61.05, lng: 9.0 },
  { key: "jotunheimen", name: { nb: "Jotunheimen", en: "Jotunheimen" }, blurb: { nb: "De høyeste toppene i Norge.", en: "The highest peaks in Norway." }, lat: 61.55, lng: 8.4 },
  { key: "rondane", name: { nb: "Rondane og Gudbrandsdalen", en: "Rondane and Gudbrandsdalen" }, blurb: { nb: "Runde topper, reinsdyr og lange dalsider.", en: "Rounded peaks, reindeer and long valley slopes." }, lat: 61.85, lng: 9.8 },
  { key: "trysil", name: { nb: "Trysil og Østerdalen", en: "Trysil and Østerdalen" }, blurb: { nb: "Furumo, elver og snøsikre vintre.", en: "Pine heath, rivers and reliable snow." }, lat: 61.4, lng: 11.6 },
  { key: "fjords", name: { nb: "Hardanger og Sognefjorden", en: "Hardanger and the Sognefjord" }, blurb: { nb: "Bratte fjordsider, fosser og frukthager.", en: "Steep fjord walls, waterfalls and orchards." }, lat: 61.0, lng: 6.6 },
  { key: "sunnmore", name: { nb: "Sunnmøre og Romsdal", en: "Sunnmøre and Romsdal" }, blurb: { nb: "Alper som stuper rett i havet.", en: "Alpine peaks that drop straight into the sea." }, lat: 62.35, lng: 7.2 },
  { key: "trondelag", name: { nb: "Trøndelag og Røros", en: "Trøndelag and Røros" }, blurb: { nb: "Bergstaden, Trollheimen og vide vidder.", en: "The mining town, Trollheimen and wide plateaus." }, lat: 62.9, lng: 10.6 },
  { key: "helgeland", name: { nb: "Helgeland", en: "Helgeland" }, blurb: { nb: "Tusenvis av øyer og De syv søstre.", en: "Thousands of islands and the Seven Sisters." }, lat: 66.0, lng: 13.2 },
  { key: "lofoten", name: { nb: "Lofoten og Vesterålen", en: "Lofoten and Vesterålen" }, blurb: { nb: "Midnattssol, hvite strender og rorbuer.", en: "Midnight sun, white beaches and rorbuer." }, lat: 68.25, lng: 14.3 },
  { key: "lyngen", name: { nb: "Lyngen og Troms", en: "Lyngen and Troms" }, blurb: { nb: "Toppturer, fjorder og nordlys.", en: "Ski touring, fjords and the northern lights." }, lat: 69.55, lng: 19.9 },
  { key: "finnmark", name: { nb: "Finnmark", en: "Finnmark" }, blurb: { nb: "Vidda, Nordkapp og samisk kultur.", en: "The plateau, the North Cape and Sámi culture." }, lat: 69.9, lng: 24.5 },
];

const categoryByKey = new Map<string, Category>(CATEGORIES.map((c) => [c.key, c]));
const regionByKey = new Map<string, Region>(REGIONS.map((r) => [r.key, r]));

export const categoryOf = (key: string | null | undefined): Category | undefined => (key ? categoryByKey.get(key) : undefined);
export const regionOf = (key: string | null | undefined): Region | undefined => (key ? regionByKey.get(key) : undefined);

export const isCategoryKey = (v: unknown): v is CategoryKey => typeof v === "string" && categoryByKey.has(v);
export const isRegionKey = (v: unknown): v is RegionKey => typeof v === "string" && regionByKey.has(v);

/** Mainland Norway, Lofoten and Finnmark; firestore.rules checks the same box. */
export const GEO_BOUNDS = { minLat: 57.5, maxLat: 71.5, minLng: 4.0, maxLng: 31.5 } as const;
