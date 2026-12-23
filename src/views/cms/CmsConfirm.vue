<script setup lang="ts">
/* The one confirmation dialog of the CMS (see src/cms/confirm.ts). */
import { nextTick, ref, watch } from "vue";
import { closeConfirm, dialog } from "../../cms/confirm.ts";

const el = ref<HTMLDialogElement | null>(null);

watch(
  () => dialog.open,
  async (open) => {
    await nextTick();
    if (!el.value) return;
    if (open && !el.value.open) el.value.showModal();
    if (!open && el.value.open) el.value.close();
  },
);
</script>

<template>
  <dialog ref="el" class="cms-dialog" aria-labelledby="cms-dialog-title" aria-describedby="cms-dialog-text" @cancel.prevent="closeConfirm(false)">
    <form v-if="dialog.options" method="dialog" @submit.prevent="closeConfirm(true)">
      <h2 id="cms-dialog-title" class="cms-card__title">{{ dialog.options.title }}</h2>
      <p id="cms-dialog-text">{{ dialog.options.text }}</p>
      <div v-if="dialog.options.noteLabel" class="cms-field">
        <label for="cms-dialog-note">{{ dialog.options.noteLabel }}</label>
        <textarea id="cms-dialog-note" v-model="dialog.note" rows="3" maxlength="1000" />
      </div>
      <div class="cms-actions">
        <button type="button" class="cms-button cms-button--ghost" autofocus @click="closeConfirm(false)">{{ dialog.options.cancel || "Avbryt" }}</button>
        <button type="submit" :class="['cms-button', { 'cms-button--danger': dialog.options.danger }]">{{ dialog.options.confirm }}</button>
      </div>
    </form>
  </dialog>
</template>
