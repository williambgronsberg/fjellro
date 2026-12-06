<script setup lang="ts">
/* Admin: create a cabin and give it to an owner. */
import { computed, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { SLUG, slugify } from "../../lib/core.ts";
import { createCabin, getCabin, listMembers } from "../../cms/api.ts";
import { attempt, notify } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";

const router = useRouter();
const { data: members } = useLoad(listMembers);
const form = reactive({ name: "", slug: "", owner: "" });
const slugTouched = ref(false);
const saving = ref(false);
watch(() => form.name, (n) => { if (!slugTouched.value) form.slug = slugify(n); });
const slugOk = computed(() => SLUG.test(form.slug));

async function create() {
  if (!form.name.trim()) return notify("Skriv navnet på hytta.", "error");
  if (!slugOk.value) return notify("Adressen kan bare ha små bokstaver a–z, tall og bindestrek.", "error");
  if (!form.owner) return notify("Velg en eier.", "error");
  saving.value = true;
  const exists = await getCabin(form.slug).catch(() => null);
  if (exists) {
    saving.value = false;
    return notify("Det finnes allerede en hytte med denne adressen.", "error");
  }
  const ok = await attempt(() => createCabin(form.slug, form.name.trim(), form.owner), "Hytta er opprettet. Den er ikke publisert ennå.");
  saving.value = false;
  if (ok !== undefined) router.push(`/cms/hytte/${form.slug}`);
}
</script>

<template>
  <h1 class="cms-title" tabindex="-1">Ny hytte</h1>
  <form class="cms-card" novalidate @submit.prevent="create">
    <div class="cms-field">
      <label for="n-name">Navn</label>
      <input id="n-name" v-model="form.name" type="text" maxlength="120" required>
    </div>
    <div class="cms-field">
      <label for="n-slug">Adresse</label>
      <input id="n-slug" v-model="form.slug" type="text" maxlength="60" required aria-describedby="n-slug-hint" @input="slugTouched = true">
      <p id="n-slug-hint" class="cms-hint">Blir en del av lenken: /hytter/<strong>{{ form.slug || "navn" }}</strong>. Kan ikke endres senere.</p>
    </div>
    <div class="cms-field">
      <label for="n-owner">Eier</label>
      <select id="n-owner" v-model="form.owner" required aria-describedby="n-owner-hint">
        <option value="" disabled>Velg …</option>
        <option v-for="m in members || []" :key="m.email" :value="m.email">{{ m.name ? `${m.name} (${m.email})` : m.email }}</option>
      </select>
      <p id="n-owner-hint" class="cms-hint">Mangler eieren? Legg dem til under <RouterLink to="/cms/eiere">Eiere</RouterLink> først.</p>
    </div>
    <button class="cms-button" type="submit" :disabled="saving">{{ saving ? "Oppretter …" : "Opprett hytte" }}</button>
  </form>
</template>
