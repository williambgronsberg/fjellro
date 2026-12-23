<script setup lang="ts">
/* Norwegian + English inputs for one text field. */
import { useId } from "vue";
import type { I18n } from "../../lib/types.ts";

const model = defineModel<I18n>({ required: true });
const props = defineProps<{ label: string; multiline?: boolean; rows?: number; maxlength?: number; hint?: string; required?: boolean; invalid?: boolean; fieldId?: string }>();
const id = useId();
</script>

<template>
  <fieldset class="cms-pair">
    <legend>{{ label }}</legend>
    <div class="cms-field">
      <label :for="fieldId || `${id}-nb`">Norsk</label>
      <textarea v-if="multiline" :id="`${id}-nb`" v-model="model.nb" lang="nb" :rows="rows || 5" :maxlength="maxlength" :required="required" :aria-describedby="hint ? `${id}-hint` : undefined" />
      <input v-else :id="fieldId || `${id}-nb`" v-model="model.nb" type="text" lang="nb" :maxlength="maxlength" :required="required" :aria-invalid="invalid || undefined" :aria-describedby="hint ? `${id}-hint` : undefined">
    </div>
    <div class="cms-field">
      <label :for="`${id}-en`">Engelsk</label>
      <textarea v-if="multiline" :id="`${id}-en`" v-model="model.en" lang="en" :rows="rows || 5" :maxlength="maxlength" />
      <input v-else :id="`${id}-en`" v-model="model.en" type="text" lang="en" :maxlength="maxlength">
    </div>
    <p v-if="hint" :id="`${id}-hint`" class="cms-hint">{{ hint }}</p>
  </fieldset>
</template>
