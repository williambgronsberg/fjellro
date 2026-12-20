/*
 * Builds src/lib/norway-map.ts: an SVG outline of mainland Norway (with its
 * coastal islands: Lofoten, Vesterålen, Senja, Magerøya, Hitra, ...) plus a
 * faint outline of the neighbouring countries, in a transverse Mercator
 * projection centred on 15°E (the UTM zone 33 meridian, which is what
 * Norwegian maps use for the whole country).
 *
 * Source: Natural Earth 1:10m admin-0 countries (public domain),
 * https://www.naturalearthdata.com/
 *
 * Regenerate:
 *   node scripts/build-norway-map.mjs                 # downloads the GeoJSON (~13 MB)
 *   node scripts/build-norway-map.mjs path/to/ne_10m_admin_0_countries.geojson
 *
 * Svalbard, Jan Mayen and Bouvetøya are dropped (everything north of 72°N or
 * west of 0°E / south of 0°). No npm dependencies.
 */
import { readFileSync, writeFileSync } from "node:fs";

const SRC_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson";
const OUT = new URL("../src/lib/norway-map.ts", import.meta.url);

const HEIGHT = 1000; // viewBox height; width follows from the projected bounds
const PAD = 0.03; // padding as a fraction of each side's extent
const TOL = 0.55; // Douglas-Peucker tolerance in viewBox units (Norway)
const TOL_NB = 1.6; // tolerance for the neighbour context shape
const MIN_AREA = 6; // drop islands smaller than this (viewBox units²)
const LON0 = 15; // central meridian (UTM zone 33)

const geo = process.argv[2]
  ? JSON.parse(readFileSync(process.argv[2], "utf8"))
  : await (await fetch(SRC_URL)).json();

const D = Math.PI / 180;
// Spherical transverse Mercator, in radians-of-arc units.
function tm(lat, lng) {
  const phi = lat * D;
  const dl = (lng - LON0) * D;
  const b = Math.cos(phi) * Math.sin(dl);
  return { x: 0.5 * Math.log((1 + b) / (1 - b)), y: Math.atan2(Math.tan(phi), Math.cos(dl)) };
}

const feature = (name) => geo.features.find((f) => f.properties.ADMIN === name);
const polys = (f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates);

// Norway, minus Svalbard / Jan Mayen / Bouvet: keep polygons whose first ring is in 57–72°N, 3–32°E.
const norway = polys(feature("Norway")).filter((p) =>
  p[0].every(([lng, lat]) => lat > 57 && lat < 72 && lng > 3 && lng < 32),
);

// Projected bounds of Norway -> scale + offsets.
let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
for (const p of norway)
  for (const [lng, lat] of p[0]) {
    const { x, y } = tm(lat, lng);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
const spanX = maxX - minX, spanY = maxY - minY;
const SCALE = HEIGHT / (spanY * (1 + 2 * PAD));
const WIDTH = Math.round(spanX * (1 + 2 * PAD) * SCALE);
const X0 = minX - spanX * PAD; // tm x at viewBox x = 0
const Y0 = maxY + spanY * PAD; // tm y at viewBox y = 0 (north is up)

const project = (lat, lng) => {
  const { x, y } = tm(lat, lng);
  return [(x - X0) * SCALE, (Y0 - y) * SCALE];
};

// Douglas-Peucker (iterative) on a closed ring.
function simplify(pts, tol) {
  if (pts.length < 5) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let best = -1, bestD = t2;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let d;
      if (len2 === 0) d = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
        d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
      }
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const area = (pts) => {
  let s = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(s / 2);
};

// Sutherland-Hodgman clip of a ring against an axis-aligned rectangle.
function clipRect(pts, x0, y0, x1, y1) {
  const edges = [
    [(p) => p[0] >= x0, (a, b) => { const t = (x0 - a[0]) / (b[0] - a[0]); return [x0, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[0] <= x1, (a, b) => { const t = (x1 - a[0]) / (b[0] - a[0]); return [x1, a[1] + t * (b[1] - a[1])]; }],
    [(p) => p[1] >= y0, (a, b) => { const t = (y0 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), y0]; }],
    [(p) => p[1] <= y1, (a, b) => { const t = (y1 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), y1]; }],
  ];
  let out = pts;
  for (const [inside, cut] of edges) {
    const inp = out; out = [];
    if (!inp.length) break;
    for (let i = 0; i < inp.length; i++) {
      const cur = inp[i], prev = inp[(i + inp.length - 1) % inp.length];
      if (inside(cur)) { if (!inside(prev)) out.push(cut(prev, cur)); out.push(cur); }
      else if (inside(prev)) out.push(cut(prev, cur));
    }
  }
  return out;
}

const f1 = (n) => { const s = n.toFixed(1); return s.endsWith(".0") ? s.slice(0, -2) : s; };
function ringPath(pts) {
  const r = [];
  for (const [x, y] of pts) {
    const p = [f1(x), f1(y)];
    const last = r[r.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) r.push(p);
  }
  if (r.length < 3) return "";
  return "M" + r[0].join(" ") + "L" + r.slice(1).map((p) => p.join(" ")).join(" ") + "Z";
}

function buildPath(polygons, tol, clip) {
  let d = "";
  for (const poly of polygons)
    for (const ring of poly) {
      let pts = clip ? clip(ring) : ring.map(([lng, lat]) => project(lat, lng));
      if (pts.length < 3 || area(pts) < MIN_AREA) continue;
      pts = simplify(pts, tol);
      if (pts.length < 3 || area(pts) < MIN_AREA) continue;
      d += ringPath(pts);
    }
  return d;
}

const NORWAY_PATH = buildPath(norway, TOL);

// Neighbours: clip in lng/lat first (keeps far-off Russia out of the projection), then to the viewBox.
const nbClip = (ring) => {
  const ll = clipRect(ring, 0, 50, 45, 75); // [lng, lat]
  if (ll.length < 3) return [];
  return clipRect(ll.map(([lng, lat]) => project(lat, lng)), -2, -2, WIDTH + 2, HEIGHT + 2);
};
const neighbours = ["Sweden", "Finland", "Russia", "Denmark"].flatMap((n) => polys(feature(n)));
const NEIGHBOURS_PATH = buildPath(neighbours, TOL_NB, nbClip);

const ts = `/*
 * Outline of mainland Norway for the cabin map. GENERATED, do not edit by hand.
 *
 * Source: Natural Earth 1:10m admin-0 countries (public domain),
 * https://www.naturalearthdata.com/ . Svalbard, Jan Mayen and Bouvetøya are
 * left out. NEIGHBOURS_PATH is Sweden, Finland, Russia and Denmark clipped to
 * the viewBox, meant to be drawn as a faint context shape.
 *
 * Projection: spherical transverse Mercator on 15°E (the UTM zone 33 central
 * meridian), north up, scaled so the country fills the viewBox with 3% padding.
 * Coastlines simplified with Douglas-Peucker (${TOL} units), rounded to 0.1.
 *
 * Regenerate with: node scripts/build-norway-map.mjs [ne_10m_admin_0_countries.geojson]
 */

export const NORWAY_WIDTH = ${WIDTH};
export const NORWAY_HEIGHT = ${HEIGHT};
export const NORWAY_VIEWBOX = "0 0 ${WIDTH} ${HEIGHT}";

const LON0 = ${LON0};
const SCALE = ${SCALE};
const X0 = ${X0};
const Y0 = ${Y0};
const D = Math.PI / 180;

/** Projects a WGS84 latitude/longitude into viewBox units (same projection as the paths). */
export function project(lat: number, lng: number): { x: number; y: number } {
  const phi = lat * D;
  const dl = (lng - LON0) * D;
  const b = Math.cos(phi) * Math.sin(dl);
  const x = 0.5 * Math.log((1 + b) / (1 - b));
  const y = Math.atan2(Math.tan(phi), Math.cos(dl));
  return { x: (x - X0) * SCALE, y: (Y0 - y) * SCALE };
}

export const NORWAY_PATH =
  "${NORWAY_PATH}";

export const NEIGHBOURS_PATH =
  "${NEIGHBOURS_PATH}";
`;
writeFileSync(OUT, ts);
console.log(
  `viewBox 0 0 ${WIDTH} ${HEIGHT}; NORWAY_PATH ${(NORWAY_PATH.length / 1024).toFixed(1)} KB; ` +
    `NEIGHBOURS_PATH ${(NEIGHBOURS_PATH.length / 1024).toFixed(1)} KB`,
);
