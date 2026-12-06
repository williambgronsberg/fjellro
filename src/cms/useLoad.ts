/* Load data when a CMS view opens; expose loading/error state and reload(). */
import { onMounted, ref, shallowRef, type Ref } from "vue";
import { errorText } from "./toast.ts";

export function useLoad<T>(fn: () => Promise<T>) {
  const data = shallowRef<T | null>(null) as Ref<T | null>;
  const loading = ref(true);
  const error = ref("");
  async function reload() {
    loading.value = true;
    error.value = "";
    try {
      data.value = await fn();
    } catch (err) {
      console.error(err);
      // A refused read means no access, not a bad value.
      error.value = String((err as { code?: string })?.code || "").includes("permission-denied")
        ? "Du har ikke tilgang til dette. Hytter og bookinger vises bare for eieren og administratoren."
        : errorText(err);
    } finally {
      loading.value = false;
    }
  }
  onMounted(reload);
  return { data, loading, error, reload };
}
