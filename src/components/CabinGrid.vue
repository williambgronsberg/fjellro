<script setup lang="ts">
import { useAsyncData, loadCabins } from "../lib/data.ts";
import { useLang } from "../composables/useLang.ts";
import CabinCard from "./CabinCard.vue";
import LoadState from "./LoadState.vue";

defineProps<{ headingLevel?: "h2" | "h3" }>();
const { t } = useLang();
const { data, pending, error, reload } = useAsyncData("cabins", loadCabins);
</script>

<template>
  <div class="cabin-grid-wrap" :aria-busy="pending ? 'true' : undefined">
    <ul v-if="data && data.length" class="cabin-grid">
      <CabinCard v-for="cabin in data" :key="cabin.slug" :cabin="cabin" :heading-level="headingLevel" />
    </ul>
    <p v-else-if="data" class="empty">{{ t.noCabins }}</p>
    <LoadState v-else :pending="pending" :error="error" @retry="reload" />
  </div>
</template>
