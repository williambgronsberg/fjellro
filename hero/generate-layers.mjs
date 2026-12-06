#!/usr/bin/env node
/*
 * Generates the 8 hero layers as transparent SVGs in public/hero/layers/.
 * Run: node hero/generate-layers.mjs
 *
 * No dependencies. A fixed seed makes the output reproducible, so the
 * same scene comes out on every run; change SEED to reroll the shapes.
 * These are illustrated stand-ins: each file can later be swapped for a
 * photographic cut-out of the same name and size (see hero/README.md).
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SEED = 20261205;
const W = 1600;
const H = 1000;
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "hero", "layers");

// Palette: mirrors styles/tokens.css (SVG images can't read CSS variables).
const C = {
  snow: "#f6f3ec",
  mist: "#dfe6e8",
  dawnHigh: "#c3d3da",
  dawnLow: "#f1e1c8",
  sun: "#f7d9a8",
  ice: "#a9bcc6",
  fjord: "#6f8b9b",
  slate: "#3f5866",
  pine: "#1f3833",
  night: "#0f1d24",
  ember: "#e9a45c",
};

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(SEED);
const rand = (min, max) => min + rng() * (max - min);

const f = (n) => Math.round(n * 10) / 10;
const pts = (list) => list.map(([x, y]) => `${f(x)},${f(y)}`).join(" ");

/* Midpoint displacement between two points: an organic, hand-cut edge. */
function mpd(a, b, depth, rough) {
  if (depth === 0) return [a];
  const span = b[0] - a[0];
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + (rng() * 2 - 1) * rough * Math.abs(span)];
  return [...mpd(a, mid, depth - 1, rough * 0.92), ...mpd(mid, b, depth - 1, rough * 0.92)];
}
function ridge(ctrl, depth, rough) {
  const out = [];
  for (let i = 0; i < ctrl.length - 1; i++) out.push(...mpd(ctrl[i], ctrl[i + 1], depth, rough));
  out.push(ctrl[ctrl.length - 1]);
  return out;
}
function yAt(line, x) {
  for (let i = 0; i < line.length - 1; i++) {
    const [x0, y0] = line[i];
    const [x1, y1] = line[i + 1];
    if (x >= x0 && x <= x1) return y0 + ((x - x0) / (x1 - x0 || 1)) * (y1 - y0);
  }
  return line[line.length - 1][1];
}
/* Smooth 1D noise in roughly -1..1: a few sine waves with random phase. */
function smoothNoise(waves, baseFreq = 0.008) {
  const parts = Array.from({ length: waves }, (_, i) => ({
    freq: baseFreq * (i + 1) * rand(0.7, 1.3),
    phase: rand(0, Math.PI * 2),
    amp: 1 / (i + 1),
  }));
  const norm = parts.reduce((s, p) => s + p.amp, 0);
  return (x) => parts.reduce((s, p) => s + Math.sin(x * p.freq + p.phase) * p.amp, 0) / norm;
}
const closedBelow =(line) => `M${f(line[0][0])},${H} L${pts(line)} L${f(line[line.length - 1][0])},${H} Z`;

/* A spruce silhouette: tiers of drooping, slightly ragged branches. */
function spruce(x, baseY, h, w) {
  const tiers = Math.max(5, Math.round(h / 16));
  const top = baseY - h;
  const left = [];
  const right = [];
  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers;
    const y = top + h * 0.92 * t;
    const half = (w / 2) * Math.pow(t, 0.85) * rand(0.82, 1.12);
    const droop = h * 0.035 * rand(0.6, 1.3);
    const inner = half * rand(0.38, 0.55);
    left.push([x - half, y + droop], [x - inner, y + droop * 0.2]);
    right.push([x + inner * rand(0.9, 1.1), y + droop * 0.2], [x + half * rand(0.9, 1.08), y + droop]);
  }
  const trunkW = Math.max(1.5, w * 0.06);
  const outline = [
    [x, top],
    ...right,
    [x + trunkW, baseY - h * 0.06],
    [x + trunkW, baseY + 2],
    [x - trunkW, baseY + 2],
    [x - trunkW, baseY - h * 0.06],
    ...left.reverse(),
  ];
  return `<polygon points="${pts(outline)}"/>`;
}

/* Grain: sparse dark specks clipped to the shape, for a printed feel. */
const grainFilter = (id, strength = 0.32) => `
  <filter id="${id}" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${strength} 0 0 0 -0.11" result="g"/>
    <feComposite in="g" in2="SourceAlpha" operator="in" result="gm"/>
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gm"/></feMerge>
  </filter>`;

/* A mountain range: body, sunlit/shadow facets, snow caps, valley haze. */
function mountainLayer({ id, ctrl, depth, rough, color, snowY, shadow, haze, hazeTop }) {
  const line = ridge(ctrl, depth, rough);
  const body = closedBelow(line);

  // Shadow faces: each peak's right (lee) side, a wedge that runs from the
  // summit down the face to the next valley and back up a ragged spur.
  let facets = "";
  for (let i = 1; i < ctrl.length - 1; i++) {
    const [px, py] = ctrl[i];
    if (!(py < ctrl[i - 1][1] && py < ctrl[i + 1][1])) continue;
    const [vx, vy] = ctrl[i + 1];
    const face = line.filter(([x]) => x > px && x < vx);
    const drop = (vy - py) * rand(1.2, 1.8) + 60;
    const foot = [px + (vx - px) * rand(0.35, 0.55), vy + drop];
    const spur = mpd(foot, [px, py], 4, 0.05);
    facets += `<polygon points="${pts([[px, py], ...face, [vx, vy + drop * 0.5], ...spur])}"/>`;
  }

  // Snow: caps that hug the summits, thicker the higher the peak rises
  // above the snowline, with the odd tongue running down a gully.
  let snow = "";
  if (snowY) {
    const wobble = smoothNoise(4);
    const tongues = smoothNoise(3, 0.02);
    const lower = line.map(([x, y]) => {
      const above = snowY - y;
      if (above <= 0) return [x, y];
      const tongue = Math.max(0, tongues(x) - 0.45) * 60;
      return [x, y + above * (1 + wobble(x) * 0.25) + 4 + tongue];
    });
    snow = `<path clip-path="url(#${id}-clip)" fill="${C.snow}" d="M${pts(line)} L${pts([...lower].reverse())} Z"/>`;
  }

  return `
  <defs>
    <clipPath id="${id}-clip"><path d="${body}"/></clipPath>
    <linearGradient id="${id}-haze" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${haze}" stop-opacity="0"/>
      <stop offset="1" stop-color="${haze}" stop-opacity="${hazeTop}"/>
    </linearGradient>
    ${grainFilter(`${id}-grain`)}
  </defs>
  <g filter="url(#${id}-grain)">
    <path fill="${color}" d="${body}"/>
    <g fill="${C.night}" fill-opacity="${shadow}" clip-path="url(#${id}-clip)">${facets}</g>
    ${snow}
    <rect clip-path="url(#${id}-clip)" x="0" y="${f(Math.min(...ctrl.map((p) => p[1])))}" width="${W}" height="${H}" fill="url(#${id}-haze)"/>
  </g>`;
}

const svg = (title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" role="img" aria-hidden="true">
  <title>${title}</title>${body}
</svg>
`;

const layers = {};

// 1. Sky: the only opaque layer.
layers["01-sky"] = svg(
  "Dawn sky",
  `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.dawnHigh}"/>
      <stop offset="0.55" stop-color="${C.mist}"/>
      <stop offset="0.82" stop-color="${C.dawnLow}"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>`
);

// 2. Sun glow and thin high cloud.
{
  let streaks = "";
  for (let i = 0; i < 7; i++) {
    const cx = rand(150, 1500);
    const cy = rand(150, 420);
    streaks += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rand(120, 320))}" ry="${f(rand(3, 9))}" fill-opacity="${f(rand(0.25, 0.5))}"/>`;
  }
  layers["02-sun"] = svg(
    "Low sun and high cloud",
    `
  <defs>
    <radialGradient id="glow" cx="1130" cy="540" r="520" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${C.sun}" stop-opacity="0.95"/>
      <stop offset="0.25" stop-color="${C.sun}" stop-opacity="0.45"/>
      <stop offset="1" stop-color="${C.sun}" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="6"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <circle cx="1130" cy="540" r="46" fill="${C.snow}" fill-opacity="0.9"/>
  <g fill="${C.snow}" filter="url(#soft)">${streaks}</g>`
  );
}

// 3. Far peaks: pale, snowy, hazed into the horizon.
layers["03-far-peaks"] = svg(
  "Distant snow peaks",
  mountainLayer({
    id: "far",
    ctrl: [[0, 560], [180, 470], [330, 420], [470, 500], [640, 455], [800, 520], [960, 400], [1080, 365], [1220, 470], [1370, 430], [1500, 500], [W, 470]],
    depth: 5,
    rough: 0.09,
    color: C.ice,
    snowY: 470,
    shadow: 0.1,
    haze: C.dawnLow,
    hazeTop: 0.85,
  })
);

// 4. Mist band drifting between the ranges.
{
  let puffs = "";
  for (let i = 0; i < 22; i++) {
    puffs += `<ellipse cx="${f(rand(-100, 1700))}" cy="${f(rand(560, 640))}" rx="${f(rand(120, 300))}" ry="${f(rand(18, 42))}" fill-opacity="${f(rand(0.35, 0.7))}"/>`;
  }
  layers["04-mist"] = svg(
    "Valley mist",
    `
  <defs><filter id="blur" x="-30%" y="-100%" width="160%" height="300%"><feGaussianBlur stdDeviation="16"/></filter></defs>
  <g fill="${C.snow}" filter="url(#blur)">${puffs}</g>`
  );
}

// 5. Mid mountains: tall at the sides, low in the middle so the title reads.
layers["05-mid-mountains"] = svg(
  "Mountain range",
  mountainLayer({
    id: "mid",
    ctrl: [[0, 520], [120, 470], [250, 430], [400, 540], [560, 600], [720, 580], [880, 620], [1040, 590], [1190, 545], [1310, 470], [1430, 425], [1530, 490], [W, 470]],
    depth: 5,
    rough: 0.08,
    color: C.fjord,
    snowY: 520,
    shadow: 0.15,
    haze: C.mist,
    hazeTop: 0.7,
  })
);

// 6. Near ridge with a sparse tree line.
{
  const line = ridge([[0, 700], [200, 660], [430, 705], [650, 680], [900, 720], [1120, 690], [1350, 650], [W, 690]], 5, 0.04);
  let trees = "";
  for (let x = 10; x < W; x += rand(14, 46)) {
    if (rng() < 0.3) continue;
    trees += spruce(x, yAt(line, x) + 6, rand(16, 38), rand(9, 17));
  }
  layers["06-near-ridge"] = svg(
    "Forested ridge",
    `
  <defs>
    <linearGradient id="near-haze" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.55" stop-color="${C.mist}" stop-opacity="0"/>
      <stop offset="1" stop-color="${C.mist}" stop-opacity="0.35"/>
    </linearGradient>
    ${grainFilter("near-grain")}
  </defs>
  <g filter="url(#near-grain)">
    <path fill="${C.slate}" d="${closedBelow(line)}"/>
    <g fill="${C.slate}">${trees}</g>
    <rect y="640" width="${W}" height="360" fill="url(#near-haze)"/>
  </g>`
  );
}

// 7. Hillside with the cabin, its windows lit.
{
  const line = ridge([[0, 820], [260, 790], [520, 810], [760, 790], [900, 782], [1060, 800], [1300, 770], [W, 800]], 5, 0.025);
  const cx = 900;
  const gy = yAt(line, cx) + 4;
  let trees = "";
  for (let x = 0; x < W; x += rand(10, 30)) {
    if (x > cx - 110 && x < cx + 120) continue;
    if (rng() < 0.25) continue;
    trees += spruce(x, yAt(line, x) + rand(8, 30), rand(28, 70), rand(14, 28));
  }
  // Cabin: gabled, turf roof, two warm windows, chimney.
  const bw = 78, bh = 38, rh = 30, oh = 9;
  const bx = cx - bw / 2, by = gy - bh;
  const cabin = `
    <g>
      <circle cx="${cx - 14}" cy="${by + 18}" r="34" fill="url(#window-glow)"/>
      <circle cx="${cx + 18}" cy="${by + 18}" r="34" fill="url(#window-glow)"/>
      <rect x="${bx}" y="${by}" width="${bw}" height="${bh + 6}" fill="${C.night}"/>
      <rect x="${cx + 16}" y="${by - rh + 2}" width="8" height="18" fill="${C.night}"/>
      <polygon fill="${C.night}" points="${pts([[bx - oh, by + 2], [cx, by - rh], [bx + bw + oh, by + 2]])}"/>
      <polyline fill="none" stroke="${C.pine}" stroke-width="3" stroke-linejoin="round" points="${pts([[bx - oh, by + 1], [cx, by - rh - 1], [bx + bw + oh, by + 1]])}"/>
      <rect x="${cx - 20}" y="${by + 13}" width="11" height="12" fill="${C.ember}"/>
      <rect x="${cx + 12}" y="${by + 13}" width="11" height="12" fill="${C.ember}"/>
      <rect x="${bx + 8}" y="${by + 16}" width="10" height="${bh - 10}" fill="${C.pine}"/>
    </g>`;
  layers["07-cabin-hill"] = svg(
    "Hillside with a lit cabin",
    `
  <defs>
    <radialGradient id="window-glow">
      <stop offset="0" stop-color="${C.ember}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="${C.ember}" stop-opacity="0"/>
    </radialGradient>
    ${grainFilter("hill-grain", 0.4)}
  </defs>
  <g filter="url(#hill-grain)">
    <path fill="${C.pine}" d="${closedBelow(line)}"/>
    <g fill="${C.pine}">${trees}</g>
  </g>
  ${cabin}`
  );
}

// 8. Foreground: framing spruces and ground that becomes the page below.
{
  const line = ridge([[0, 850], [300, 872], [620, 862], [900, 880], [1200, 866], [W, 848]], 5, 0.02);
  let trees = "";
  const big = [
    [60, 990, 560, 190], [190, 985, 430, 150], [-30, 995, 640, 210], [290, 975, 260, 96],
    [1560, 990, 600, 200], [1430, 985, 440, 160], [1660, 995, 660, 220], [1330, 975, 250, 92],
    [610, 965, 150, 56], [1050, 968, 190, 70],
  ];
  for (const [x, y, h, w] of big) trees += spruce(x, y, h, w);
  layers["08-foreground"] = svg(
    "Foreground spruce trees",
    `
  <defs>${grainFilter("fg-grain", 0.42)}</defs>
  <g filter="url(#fg-grain)" fill="${C.night}">
    <path d="${closedBelow(line)}"/>
    ${trees}
  </g>`
  );
}

mkdirSync(OUT, { recursive: true });
for (const [name, content] of Object.entries(layers)) {
  writeFileSync(join(OUT, `${name}.svg`), content);
  console.log(`wrote hero/layers/${name}.svg (${(content.length / 1024).toFixed(1)} KB)`);
}
