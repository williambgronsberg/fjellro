<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import CabinGrid from "../../components/CabinGrid.vue";

const { s } = useLang();
useHead({
  title: () => `${s.value.cabinsTitle} – Fjellro`,
  meta: [{ name: "description", content: () => s.value.cabinsLead }],
});
</script>

<template>
  <section class="section page-intro">
    <div class="section__inner">
      <h1 class="page-title">{{ s.cabinsTitle }}</h1>
      <p class="page-lead">{{ s.cabinsLead }}</p>
      <CabinGrid heading-level="h2" />
    </div>
  </section>
</template>
