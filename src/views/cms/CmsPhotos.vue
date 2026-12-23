<script setup lang="ts">
/* Upload (resized in the browser), alt text, credit, order and delete. The first photo is the cover. */
import { computed, ref, watch } from "vue";
import { addPhoto, deletePhoto, swapPhotoOrder, updatePhotoText } from "../../cms/api.ts";
import { preparePhoto } from "../../cms/photos.ts";
import { askConfirm } from "../../cms/confirm.ts";
import { attempt, errorText, notify } from "../../cms/toast.ts";
import { photoSrc } from "../../lib/data.ts";
import type { Photo } from "../../lib/types.ts";

const props = defineProps<{ slug: string; initial: Photo[]; cabinName: string }>();
const emit = defineEmits<{ dirty: [count: number] }>();
type Row = Photo & { credit: string; savedText: string };
const textOf = (p: { alt: Photo["alt"]; credit: string }) => JSON.stringify([p.alt.nb.trim(), p.alt.en.trim(), p.credit.trim()]);
const photos = ref<Row[]>(
  props.initial.map((p) => {
    const row = { ...p, alt: { ...p.alt }, credit: p.credit ?? "" };
    return { ...row, savedText: textOf(row) };
  }),
);
const isDirty = (p: Row) => textOf(p) !== p.savedText;
const dirtyCount = computed(() => photos.value.filter(isDirty).length);
watch(dirtyCount, (n) => emit("dirty", n));
const missingAlt = computed(() => photos.value.filter((p) => !p.alt.nb.trim()).length);
const uploading = ref("");
const fileInput = ref<HTMLInputElement | null>(null);

async function upload(e: Event) {
  const files = Array.from((e.target as HTMLInputElement).files || []);
  for (const [i, file] of files.entries()) {
    uploading.value = `Laster opp ${i + 1} av ${files.length} …`;
    try {
      const p = await preparePhoto(file);
      const sort = photos.value.length ? Math.max(...photos.value.map((x) => x.sort)) + 1 : 0;
      const photo = { mime: p.mime, thumb: p.thumb, width: p.width, height: p.height, alt: { nb: "", en: "" }, sort };
      const id = await addPhoto(props.slug, photo, { mime: p.mime, data: p.full });
      photos.value.push({ ...photo, id, credit: "", savedText: textOf({ alt: photo.alt, credit: "" }) });
    } catch (err) {
      console.error(err);
      notify(`${file.name}: ${errorText(err)}`, "error");
    }
  }
  uploading.value = "";
  if (fileInput.value) fileInput.value.value = "";
  if (files.length) notify("Bildene er lastet opp. Husk å skrive bildetekst for skjermlesere.");
}

async function saveText(p: Row) {
  p.credit = p.credit.trim();
  const ok = await attempt(() => updatePhotoText(props.slug, p.id, { nb: p.alt.nb.trim(), en: p.alt.en.trim() }, p.credit), "Bildetekst og kreditering er lagret.");
  if (ok !== undefined) p.savedText = textOf(p);
}

async function saveAll() {
  for (const p of photos.value.filter(isDirty)) await saveText(p);
}

async function move(i: number, dir: -1 | 1) {
  const a = photos.value[i];
  const b = photos.value[i + dir];
  if (!a || !b) return;
  const ok = await attempt(() => swapPhotoOrder(props.slug, a, b), null);
  if (ok === undefined) return;
  [a.sort, b.sort] = [b.sort, a.sort];
  photos.value.sort((x, y) => x.sort - y.sort);
  notify(i + dir === 0 ? "Bildet er nå forsidebilde." : "Rekkefølgen er endret.");
}

async function remove(p: Row) {
  const yes = await askConfirm({ title: "Slette bildet?", text: "Bildet slettes for godt. Det kan ikke angres.", confirm: "Slett bildet", danger: true });
  if (yes === null) return;
  const ok = await attempt(() => deletePhoto(props.slug, p.id), "Bildet er slettet.");
  if (ok !== undefined) photos.value = photos.value.filter((x) => x.id !== p.id);
}
</script>

<template>
  <section class="cms-card" aria-labelledby="photos-title">
    <h2 id="photos-title" class="cms-card__title">Bilder</h2>
    <p>Bildene skaleres ned i nettleseren før de lagres. Det første bildet er forsidebildet. Skriv en kort bildetekst som beskriver hva bildet viser.</p>
    <div class="cms-field">
      <label for="photo-upload">Last opp bilder (JPG, PNG, HEIC eller WebP)</label>
      <input id="photo-upload" ref="fileInput" type="file" accept="image/*" multiple :disabled="!!uploading" @change="upload">
    </div>
    <p v-if="uploading" class="muted" role="status">{{ uploading }}</p>
    <p v-if="missingAlt" class="cms-hint cms-hint--warn">{{ missingAlt }} {{ missingAlt === 1 ? "bilde mangler" : "bilder mangler" }} bildetekst på norsk. Bildeteksten leses opp for blinde og vises hvis bildet ikke laster.</p>
    <div v-if="dirtyCount" class="cms-actions" role="status">
      <span>{{ dirtyCount }} {{ dirtyCount === 1 ? "bilde har" : "bilder har" }} ulagret tekst.</span>
      <button class="cms-button cms-button--small" type="button" @click="saveAll">Lagre all tekst</button>
    </div>
    <ol v-if="photos.length" class="cms-photos">
      <li v-for="(p, i) in photos" :key="p.id" class="cms-photo">
        <img :src="photoSrc(p.mime, p.thumb)" :alt="p.alt.nb || `${cabinName}, bilde ${i + 1}`" :width="p.width" :height="p.height" loading="lazy">
        <div class="cms-photo__body">
          <p class="cms-photo__label">Bilde {{ i + 1 }}<span v-if="i === 0" class="cms-badge cms-badge--ok">forsidebilde</span><span v-if="isDirty(p)" class="cms-badge cms-badge--warn">ulagret</span></p>
          <div class="cms-field">
            <label :for="`alt-nb-${p.id}`">Bildetekst, norsk</label>
            <input :id="`alt-nb-${p.id}`" v-model="p.alt.nb" type="text" maxlength="200" lang="nb">
          </div>
          <div class="cms-field">
            <label :for="`alt-en-${p.id}`">Bildetekst, engelsk</label>
            <input :id="`alt-en-${p.id}`" v-model="p.alt.en" type="text" maxlength="200" lang="en">
          </div>
          <div class="cms-field">
            <label :for="`credit-${p.id}`">Kreditering (valgfritt)</label>
            <input :id="`credit-${p.id}`" v-model="p.credit" type="text" maxlength="300" :aria-describedby="`credit-${p.id}-hint`">
            <p :id="`credit-${p.id}-hint`" class="cms-hint">Vises under bildet, f.eks. «Foto: Kari Nordmann, CC BY 4.0». Tomt hvis du har tatt bildet selv.</p>
          </div>
          <div class="cms-actions">
            <button class="cms-button cms-button--small" type="button" @click="saveText(p)">Lagre tekst</button>
            <button class="cms-button cms-button--ghost cms-button--small" type="button" :disabled="i === 0" :aria-label="`Flytt bilde ${i + 1} opp`" @click="move(i, -1)">↑ Opp</button>
            <button class="cms-button cms-button--ghost cms-button--small" type="button" :disabled="i === photos.length - 1" :aria-label="`Flytt bilde ${i + 1} ned`" @click="move(i, 1)">↓ Ned</button>
            <button class="cms-button cms-button--danger cms-button--small" type="button" :aria-label="`Slett bilde ${i + 1}`" @click="remove(p)">Slett</button>
          </div>
        </div>
      </li>
    </ol>
    <p v-else class="muted">Ingen bilder ennå.</p>
  </section>
</template>
