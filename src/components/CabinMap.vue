<script setup lang="ts">
/*
 * One dot per cabin, merged into numbered rings where dots would be closer
 * than a finger (44px on touch screens). Tap a ring to zoom in; at full zoom
 * a ring opens a list of the cabins there. Zoom with the + / - buttons;
 * drag to move the map when zoomed in (touch or mouse), pinch to zoom on touch.
 *
 * Keyboard: the markers form one tab stop; arrow keys move to the nearest
 * marker in that direction, Enter/Space opens it, Escape closes the card.
 *
 * Before the page is mounted every cabin is a plain dot (the same markup the
 * prerender produces); clustering needs the measured width, so it starts after.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useLang } from "../composables/useLang.ts";
import { regionOf } from "../lib/catalog.ts";
import { formatNok } from "../lib/core.ts";
import type { CabinSummary } from "../lib/data.ts";
import { pick } from "../lib/i18n.ts";
import { NEIGHBOURS_PATH, NORWAY_HEIGHT, NORWAY_PATH, NORWAY_WIDTH, project } from "../lib/norway-map.ts";
import MapCard from "./MapCard.vue";

const props = defineProps<{ cabins: CabinSummary[]; activeSlug: string | null; linkQuery?: Record<string, string> }>();
const emit = defineEmits<{ hover: [slug: string | null]; select: [slug: string]; "show-in-list": [slug: string] }>();
const { lang, t } = useLang();

const W = NORWAY_WIDTH;
const H = NORWAY_HEIGHT;
const MAX_ZOOM = 8;
/** Room around the country so a pin or ring on the coast (Finnmark, the west coast) is never cut off by the edge. */
const PAD = 44;
const VW = W + 2 * PAD;
const VH = H + 2 * PAD;

interface Dot { cabin: CabinSummary; x: number; y: number; label: string }
interface Marker { key: string; x: number; y: number; dots: Dot[]; label: string }

const dots = computed<Dot[]>(() => {
  const out: Dot[] = [];
  for (const cabin of props.cabins) {
    if (!cabin.geo) continue;
    const { x, y } = project(cabin.geo.lat, cabin.geo.lng);
    const region = regionOf(cabin.region);
    const price = Number.isInteger(cabin.priceNight) ? t.value.priceFrom(formatNok(cabin.priceNight as number, lang.value)) : "";
    out.push({ cabin, x, y, label: t.value.browse.map.dot(pick(cabin.name, lang.value).text, region ? pick(region.name, lang.value).text : "", price) });
  }
  return out;
});
const withoutGeo = computed(() => props.cabins.length - dots.value.length);

// ----- view: zoom and centre -----------------------------------------------------

const root = ref<HTMLElement | null>(null);
const svg = ref<SVGSVGElement | null>(null);
const width = ref(0); // px width of the drawing, 0 until mounted
const coarse = ref(false);
const zoom = ref(1);
const cx = ref(W / 2);
const cy = ref(H / 2);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const vw = computed(() => VW / zoom.value);
const vh = computed(() => VH / zoom.value);
const vx = computed(() => clamp(cx.value - vw.value / 2, -PAD, W + PAD - vw.value));
const vy = computed(() => clamp(cy.value - vh.value / 2, -PAD, H + PAD - vh.value));
const viewBox = computed(() => `${vx.value.toFixed(1)} ${vy.value.toFixed(1)} ${vw.value.toFixed(1)} ${vh.value.toFixed(1)}`);
/** viewBox units per CSS pixel; 0 before the width is known. */
const unit = computed(() => (width.value ? vw.value / width.value : 0));

function setView(z: number, x: number, y: number) {
  zoom.value = clamp(z, 1, MAX_ZOOM);
  cx.value = clamp(x, -PAD + VW / zoom.value / 2, W + PAD - VW / zoom.value / 2);
  cy.value = clamp(y, -PAD + VH / zoom.value / 2, H + PAD - VH / zoom.value / 2);
}
const zoomBy = (f: number) => setView(zoom.value * f, cx.value, cy.value);
const resetView = () => setView(1, W / 2, H / 2);

// ----- markers -------------------------------------------------------------------

const sepPx = computed(() => (coarse.value ? 44 : 28));
const R = W / 100; // the original dot radius, used until the width is known
const hitR = computed(() => (unit.value ? (sepPx.value / 2) * unit.value : R * 2.4));
const dotR = computed(() => (unit.value ? (coarse.value ? 6.5 : 5) * unit.value : R));
const bubbleR = computed(() => 15 * unit.value);

const markers = computed<Marker[]>(() => {
  if (!unit.value) return dots.value.map((d) => ({ key: d.cabin.slug, x: d.x, y: d.y, dots: [d], label: d.label }));
  const sep = sepPx.value * unit.value;
  const groups: { x: number; y: number; dots: Dot[] }[] = [];
  // Sorted by position so the same cabins always end up in the same ring, whatever the list order.
  for (const d of [...dots.value].sort((a, b) => a.x - b.x || a.y - b.y)) {
    const g = groups.find((c) => Math.hypot(c.x - d.x, c.y - d.y) < sep);
    if (g) {
      g.x = (g.x * g.dots.length + d.x) / (g.dots.length + 1);
      g.y = (g.y * g.dots.length + d.y) / (g.dots.length + 1);
      g.dots.push(d);
    } else groups.push({ x: d.x, y: d.y, dots: [d] });
  }
  return groups.map((g) =>
    g.dots.length === 1
      ? { key: g.dots[0].cabin.slug, x: g.dots[0].x, y: g.dots[0].y, dots: g.dots, label: g.dots[0].label }
      : { key: `c:${g.dots[0].cabin.slug}:${g.dots.length}`, x: g.x, y: g.y, dots: g.dots, label: t.value.browse.map.cluster(g.dots.length) },
  );
});

// ----- selection -------------------------------------------------------------------

const selected = ref<string[]>([]);
const tabStop = ref<string | null>(null);
const selectedDots = computed(() => dots.value.filter((d) => selected.value.includes(d.cabin.slug)));
const isSelected = (m: Marker) => m.dots.every((d) => selected.value.includes(d.cabin.slug));
const markerOf = (slug: string | null) => (slug ? markers.value.find((m) => m.dots.some((d) => d.cabin.slug === slug)) : undefined);
const activeMarker = computed(() => markerOf(props.activeSlug) || markers.value.find((m) => selected.value.length && isSelected(m)));
const stop = computed(() => (markers.value.some((m) => m.key === tabStop.value) ? tabStop.value : markers.value[0]?.key));

watch(dots, (list) => {
  const have = new Set(list.map((d) => d.cabin.slug));
  if (selected.value.some((s) => !have.has(s))) selected.value = [];
});

const focusMarker = (key: string) => root.value?.querySelector<SVGGElement>(`[data-dot="${CSS.escape(key)}"]`)?.focus();

function activate(m: Marker, viaKey = false) {
  if (suppressClick) return;
  if (m.dots.length === 1) {
    selected.value = [m.dots[0].cabin.slug];
    emit("select", m.dots[0].cabin.slug);
    return;
  }
  const xs = m.dots.map((d) => d.x);
  const ys = m.dots.map((d) => d.y);
  const spread = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (zoom.value >= MAX_ZOOM || spread < 1.5) {
    selected.value = m.dots.map((d) => d.cabin.slug);
    return;
  }
  selected.value = [];
  setView(zoom.value * 2.2, m.x, m.y);
  if (viaKey) {
    void nextTick(() => {
      const near = [...markers.value].sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
      if (near) focusMarker(near.key);
    });
  }
}

function move(from: Marker, key: string) {
  const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[key];
  if (!dir) return;
  let best: Marker | null = null;
  let bestScore = Infinity;
  for (const m of markers.value) {
    if (m === from) continue;
    const dx = m.x - from.x;
    const dy = m.y - from.y;
    const along = dx * dir[0] + dy * dir[1];
    if (along <= 0) continue;
    const across = Math.abs(dx * dir[1] - dy * dir[0]);
    const score = along + across * 2;
    if (score < bestScore) { bestScore = score; best = m; }
  }
  if (best) focusMarker(best.key);
}

function onKey(e: KeyboardEvent, m: Marker) {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    activate(m, true);
  } else if (e.key === "Escape" && selected.value.length) {
    selected.value = [];
  } else if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    move(m, e.key);
  }
}

/** Keep a focused marker inside the visible part of a zoomed map. */
function reveal(m: Marker) {
  const pad = 20 * unit.value;
  if (zoom.value > 1 && (m.x < vx.value + pad || m.x > vx.value + vw.value - pad || m.y < vy.value + pad || m.y > vy.value + vh.value - pad)) setView(zoom.value, m.x, m.y);
}

async function close() {
  const first = selected.value[0];
  const m = markerOf(first);
  selected.value = [];
  await nextTick();
  if (m) focusMarker(m.key);
}

// ----- drag to move (when zoomed in) and pinch to zoom, with pointer events so touch and mouse behave the same ----

const pointers = new Map<number, { x: number; y: number }>();
let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
let pinch: { dist: number; zoom: number } | null = null;
let suppressClick = false;
const pinchDistance = () => {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};
function onPointerDown(e: PointerEvent) {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    drag = null;
    pinch = { dist: pinchDistance() || 1, zoom: zoom.value };
    suppressClick = true;
  } else if (pointers.size === 1 && zoom.value > 1) {
    drag = { x: e.clientX, y: e.clientY, cx: cx.value, cy: cy.value, moved: false };
  }
}
function onPointerMove(e: PointerEvent) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX;
  p.y = e.clientY;
  if (pinch && pointers.size === 2) {
    setView(pinch.zoom * (pinchDistance() / pinch.dist), cx.value, cy.value);
    return;
  }
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    svg.value?.setPointerCapture(e.pointerId);
  }
  setView(zoom.value, drag.cx - dx * unit.value, drag.cy - dy * unit.value);
}
function onPointerEnd(e: PointerEvent) {
  pointers.delete(e.pointerId);
  if (pinch && pointers.size < 2) pinch = null;
  if (drag?.moved || pinch || suppressClick) {
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
  }
  drag = null;
}

// ----- measuring ---------------------------------------------------------------------

let observer: ResizeObserver | undefined;
const measure = () => (width.value = svg.value?.clientWidth || 0);
onMounted(() => {
  coarse.value = window.matchMedia("(pointer: coarse)").matches;
  if (typeof ResizeObserver !== "undefined") observer = new ResizeObserver(measure);
  // The drawing is not there while there is nothing to show, so follow it in and out.
  watch(svg, (el, old) => {
    if (old) observer?.unobserve(old);
    if (el) observer?.observe(el);
    measure();
  }, { immediate: true });
});
onBeforeUnmount(() => observer?.disconnect());
</script>

<template>
  <div ref="root" class="cabin-map">
    <p v-if="!cabins.length" class="cabin-map__empty" role="status">{{ t.browse.map.empty }}</p>
    <div v-else class="cabin-map__stage">
      <svg
        ref="svg"
        :class="['norway-map', 'cabin-map__svg', { 'is-zoomed': zoom > 1 }]"
        :viewBox="viewBox"
        role="group"
        :aria-label="t.browse.map.label"
        focusable="false"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerEnd"
        @pointercancel="onPointerEnd"
      >
        <path v-if="NEIGHBOURS_PATH" class="norway-map__neighbours" :d="NEIGHBOURS_PATH" />
        <path class="norway-map__land" :d="NORWAY_PATH" />
        <g class="map-dots">
          <g
            v-for="m in markers"
            :key="m.key"
            :data-dot="m.key"
            :class="['map-dot', m.dots.length > 1 ? 'map-dot--cluster' : `cat--${m.dots[0].cabin.category || 'none'}`, { 'is-selected': isSelected(m) && selected.length > 0 }]"
            role="button"
            :tabindex="m.key === stop ? 0 : -1"
            :aria-label="m.label"
            :aria-pressed="m.dots.length === 1 ? (isSelected(m) && selected.length > 0 ? 'true' : 'false') : undefined"
            @click="activate(m)"
            @keydown="onKey($event, m)"
            @focus="tabStop = m.key; reveal(m); emit('hover', m.dots.length === 1 ? m.dots[0].cabin.slug : null)"
            @blur="emit('hover', null)"
            @mouseenter="emit('hover', m.dots.length === 1 ? m.dots[0].cabin.slug : null)"
            @mouseleave="emit('hover', null)"
          >
            <circle class="map-dot__hit" :cx="m.x" :cy="m.y" :r="hitR" />
            <template v-if="m.dots.length > 1">
              <circle class="map-dot__bubble" :cx="m.x" :cy="m.y" :r="bubbleR" />
              <text class="map-dot__count" :x="m.x" :y="m.y" text-anchor="middle" dominant-baseline="central" :font-size="bubbleR * 0.95">{{ m.dots.length }}</text>
            </template>
            <circle v-else class="map-dot__dot" :cx="m.x" :cy="m.y" :r="dotR" />
          </g>
        </g>
        <g v-if="activeMarker" class="map-ring" aria-hidden="true">
          <circle :cx="activeMarker.x" :cy="activeMarker.y" :r="activeMarker.dots.length > 1 ? bubbleR * 1.25 : unit ? dotR * 1.9 : R * 2.5" />
          <circle v-if="activeMarker.dots.length === 1" class="map-ring__core" :cx="activeMarker.x" :cy="activeMarker.y" :r="unit ? dotR * 1.2 : R * 1.3" />
        </g>
      </svg>
      <div class="map-zoom" role="group" :aria-label="t.browse.map.label">
        <button type="button" :disabled="zoom >= MAX_ZOOM" :aria-label="t.browse.map.zoomIn" @click="zoomBy(2)">+</button>
        <button type="button" :disabled="zoom <= 1" :aria-label="t.browse.map.zoomOut" @click="zoomBy(0.5)">−</button>
        <button v-if="zoom > 1" type="button" class="map-zoom__reset" :aria-label="t.browse.map.zoomReset" @click="resetView">⤢</button>
      </div>
    </div>
    <template v-if="cabins.length">
    <p class="cabin-map__hint cabin-map__hint--keys">{{ t.browse.map.hint }}</p>
    <p class="cabin-map__hint cabin-map__hint--touch">{{ t.browse.map.hintTouch }}</p>
    <p v-if="withoutGeo" class="cabin-map__hint">{{ t.browse.map.noGeo(withoutGeo) }}</p>
    </template>

    <div v-if="selectedDots.length" class="map-card" role="region" :aria-label="t.browse.map.card" @keydown.esc="close">
      <MapCard :key="selectedDots.map((d) => d.cabin.slug).join()" :cabins="selectedDots.map((d) => d.cabin)" :link-query="linkQuery" @close="close" @show-in-list="emit('show-in-list', $event)" />
    </div>
  </div>
</template>
