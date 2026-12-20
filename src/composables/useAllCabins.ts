/* All published cabins, browser only and cached, for "more cabins" rows that must not bloat each prerendered cabin page. */
import { onMounted, ref } from "vue";
import { loadCabins, type CabinSummary } from "../lib/data.ts";

let cache: Promise<CabinSummary[]> | null = null;

export function useAllCabins() {
  const cabins = ref<CabinSummary[] | null>(null);
  onMounted(() => {
    cache ??= loadCabins();
    cache.then(
      (list) => (cabins.value = list),
      () => { cache = null; },
    );
  });
  return cabins;
}
