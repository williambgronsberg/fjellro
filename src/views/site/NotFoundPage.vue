<script setup lang="ts">
import { useHead } from "@unhead/vue";
import { useLang } from "../../composables/useLang.ts";
import { routeName } from "../../lib/i18n.ts";

const { lang, s } = useLang();
useHead({ title: () => `${s.value.notFoundTitle} – Fjellro` });
</script>

<template>
  <section class="section page-intro">
    <div class="section__inner section__inner--narrow">
      <h1 class="page-title">{{ s.notFoundTitle }}</h1>
      <p class="page-lead">{{ s.notFoundText }}</p>
      <p><RouterLink class="button" :to="{ name: routeName('home', lang) }">{{ s.toFront }}</RouterLink></p>
    </div>
  </section>
</template>
