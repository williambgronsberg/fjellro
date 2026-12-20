<script setup lang="ts">
/* Main photo (thumbnail first, full size loaded on demand) and thumbnails. */
import { computed, onMounted, ref } from "vue";
import { loadFullPhoto, photoSrc } from "../lib/data.ts";
import { pick, strings } from "../lib/i18n.ts";
import type { Lang, Photo } from "../lib/types.ts";

const props = defineProps<{ slug: string; name: string; photos: Photo[]; lang: Lang }>();
const active = ref(0);
const full = ref<Record<string, string | null>>({});
const photo = computed<Photo | undefined>(() => props.photos[active.value]);
const mainSrc = computed(() => (photo.value ? full.value[photo.value.id] || photoSrc(photo.value.mime, photo.value.thumb) : ""));
const alt = (p: Photo, i: number) => pick(p.alt, props.lang).text || `${props.name} ${i + 1}`;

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
onMounted(() => show(0));
</script>

<template>
  <section v-if="photo" class="gallery" :aria-label="strings[lang].photosOf(name)">
    <figure class="gallery__main">
      <img class="gallery__image" :src="mainSrc" :alt="alt(photo, active)" :width="photo.width" :height="photo.height" fetchpriority="high">
      <figcaption v-if="photo.credit" class="gallery__credit">{{ photo.credit }}</figcaption>
    </figure>
    <ul v-if="photos.length > 1" class="gallery__thumbs">
      <li v-for="(p, i) in photos" :key="p.id">
        <button type="button" class="gallery__thumb" :aria-pressed="i === active ? 'true' : 'false'" @click="show(i)">
          <img :src="photoSrc(p.mime, p.thumb)" :alt="alt(p, i)" :width="p.width" :height="p.height" loading="lazy" decoding="async">
        </button>
      </li>
    </ul>
  </section>
</template>
