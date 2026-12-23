<script setup lang="ts">
/*
 * Main photo (thumbnail first, full size loaded on demand), thumbnails,
 * previous/next buttons and a full-screen viewer (GalleryLightbox).
 */
import { computed, onMounted, ref } from "vue";
import { loadFullPhoto, photoSrc } from "../lib/data.ts";
import { pick, strings } from "../lib/i18n.ts";
import type { Lang, Photo } from "../lib/types.ts";
import GalleryLightbox from "./GalleryLightbox.vue";

const props = defineProps<{ slug: string; name: string; photos: Photo[]; lang: Lang }>();
const g = computed(() => strings[props.lang].cabinPage.gallery);
const active = ref(0);
const open = ref(false);
const full = ref<Record<string, string | null>>({});
const photo = computed<Photo | undefined>(() => props.photos[active.value]);
/** Full size if loaded, else the thumbnail. A prerendered page has only the first thumbnail until the cabin reloads (data.ts, leanPhotos). */
const srcOf = (p: Photo) => full.value[p.id] || (p.thumb ? photoSrc(p.mime, p.thumb) : undefined);
const alt = (p: Photo, i: number) => pick(p.alt, props.lang).text || `${props.name} ${i + 1}`;
/** Credits are stored as typed by the owner ("Foto: …"); the English page says "Photo:". */
const credit = (p: Photo) => (props.lang === "en" ? (p.credit || "").replace(/^Foto\s*:/i, `${g.value.creditPrefix}:`) : p.credit || "");

async function show(i: number) {
  active.value = i;
  const p = props.photos[i];
  if (!p || p.id in full.value) return;
  try {
    full.value = { ...full.value, [p.id]: await loadFullPhoto(props.slug, p.id) };
  } catch {
    /* keep the thumbnail */
  }
}
const step = (n: number) => show((active.value + n + props.photos.length) % props.photos.length);
// Swipe the main photo like the viewer: a mostly horizontal drag of at least 40px.
let startX = 0;
let startY = 0;
let swiped = false;
function down(e: PointerEvent) {
  startX = e.clientX;
  startY = e.clientY;
  swiped = false;
}
function up(e: PointerEvent) {
  const dx = e.clientX - startX;
  const dy = e.clientY - startY;
  if (props.photos.length > 1 && Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
    swiped = true;
    step(dx < 0 ? 1 : -1);
  }
}
/** A swipe ends in a click on the photo: don't open the viewer for it. */
function openViewer() {
  if (swiped) swiped = false;
  else open.value = true;
}
/*
 * The thumbnail strip shows its images only after mount: the prerendered
 * HTML then carries no thumbnail at all (the first one is already the main
 * image), and the browser's first render matches it.
 */
const mounted = ref(false);
const thumbSrc = (p: Photo) => (mounted.value && p.thumb ? photoSrc(p.mime, p.thumb) : undefined);
onMounted(() => {
  mounted.value = true;
  show(0);
});
</script>

<template>
  <section v-if="photo" class="gallery" :aria-label="strings[lang].photosOf(name)">
    <figure class="gallery__main" @pointerdown="down" @pointerup="up">
      <button type="button" class="gallery__open" :aria-label="g.open(active + 1, photos.length)" @click="openViewer">
        <img class="gallery__image" :src="srcOf(photo)" :alt="alt(photo, active)" :width="photo.width" :height="photo.height" fetchpriority="high">
      </button>
      <template v-if="photos.length > 1">
        <button type="button" class="gallery__step gallery__step--prev" :aria-label="g.prev" @click="step(-1)">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <button type="button" class="gallery__step gallery__step--next" :aria-label="g.next" @click="step(1)">
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <p class="gallery__count">{{ active + 1 }} / {{ photos.length }}</p>
      </template>
      <figcaption v-if="credit(photo)" class="gallery__credit">{{ credit(photo) }}</figcaption>
    </figure>
    <ul v-if="photos.length > 1" class="gallery__thumbs">
      <li v-for="(p, i) in photos" :key="p.id">
        <button type="button" class="gallery__thumb" :aria-pressed="i === active ? 'true' : 'false'" :aria-label="thumbSrc(p) ? undefined : alt(p, i)" @click="show(i)">
          <img v-if="thumbSrc(p)" :src="thumbSrc(p)" :alt="alt(p, i)" :width="p.width" :height="p.height" loading="lazy" decoding="async">
          <span v-else class="gallery__thumb-wait" aria-hidden="true"></span>
        </button>
      </li>
    </ul>
    <GalleryLightbox :open="open" :index="active" :photos="photos" :name="name" :lang="lang" :src-of="srcOf" :alt-of="alt" :credit-of="credit" @update:index="show" @close="open = false" />
  </section>
</template>
