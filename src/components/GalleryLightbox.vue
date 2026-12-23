<script setup lang="ts">
/*
 * Full-screen photo viewer on a native modal <dialog>: the browser traps
 * focus, closes on Esc and puts focus back where it was. Arrow keys and
 * swipe move between photos. Motion is off under prefers-reduced-motion.
 */
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { strings } from "../lib/i18n.ts";
import type { Lang, Photo } from "../lib/types.ts";
import "../styles/gallery.css";

const props = defineProps<{
  open: boolean;
  index: number;
  photos: Photo[];
  name: string;
  lang: Lang;
  srcOf: (p: Photo) => string | undefined;
  altOf: (p: Photo, i: number) => string;
  creditOf: (p: Photo) => string;
}>();
const emit = defineEmits<{ close: []; "update:index": [i: number] }>();

const g = computed(() => strings[props.lang].cabinPage.gallery);
const dialog = ref<HTMLDialogElement | null>(null);
const photo = computed(() => props.photos[props.index]);
const many = computed(() => props.photos.length > 1);

const go = (step: number) => {
  const n = props.photos.length;
  if (n > 1) emit("update:index", (props.index + step + n) % n);
};

watch(
  () => props.open,
  async (open) => {
    await nextTick();
    const d = dialog.value;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  },
);
onMounted(() => {
  if (props.open && dialog.value && !dialog.value.open) dialog.value.showModal();
});

function onKey(e: KeyboardEvent) {
  if (e.key === "ArrowLeft") go(-1);
  else if (e.key === "ArrowRight") go(1);
  else return;
  e.preventDefault();
}

// Swipe: a mostly horizontal drag of at least 40px.
let startX = 0;
let startY = 0;
function down(e: PointerEvent) {
  startX = e.clientX;
  startY = e.clientY;
}
function up(e: PointerEvent) {
  const dx = e.clientX - startX;
  const dy = e.clientY - startY;
  if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
}

/** A click on the dark backdrop (the dialog itself) closes it. */
function onBackdrop(e: MouseEvent) {
  if (e.target === dialog.value) emit("close");
}
</script>

<template>
  <dialog v-if="open" ref="dialog" class="lightbox" :aria-label="g.dialog(name)" @close="emit('close')" @keydown="onKey" @click="onBackdrop">
    <div class="lightbox__bar">
      <p class="lightbox__count" aria-live="polite">{{ g.counter(index + 1, photos.length) }}</p>
      <button type="button" class="lightbox__btn" :aria-label="g.close" @click="emit('close')">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
      </button>
    </div>
    <figure v-if="photo" class="lightbox__stage" @pointerdown="down" @pointerup="up">
      <img class="lightbox__image" :src="srcOf(photo)" :alt="altOf(photo, index)" :width="photo.width" :height="photo.height" draggable="false">
      <figcaption v-if="creditOf(photo)" class="lightbox__credit">{{ creditOf(photo) }}</figcaption>
    </figure>
    <template v-if="many">
      <button type="button" class="lightbox__btn lightbox__nav lightbox__nav--prev" :aria-label="g.prev" @click="go(-1)">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
      <button type="button" class="lightbox__btn lightbox__nav lightbox__nav--next" :aria-label="g.next" @click="go(1)">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
    </template>
  </dialog>
</template>
