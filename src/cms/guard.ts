/* Warn before leaving a screen with unsaved changes (route change, reload, closed tab). */
import { onBeforeUnmount, onMounted } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import { askConfirm } from "./confirm.ts";

export const LEAVE_TEXT = "Du har ulagrede endringer. Hvis du forlater siden, går de tapt.";

export function useUnsavedGuard(isDirty: () => boolean) {
  const beforeUnload = (e: BeforeUnloadEvent) => {
    if (!isDirty()) return;
    e.preventDefault();
    e.returnValue = "";
  };
  onMounted(() => window.addEventListener("beforeunload", beforeUnload));
  onBeforeUnmount(() => window.removeEventListener("beforeunload", beforeUnload));
  onBeforeRouteLeave(async () => {
    if (!isDirty()) return true;
    return (await askConfirm({ title: "Forlate siden?", text: LEAVE_TEXT, confirm: "Forlat siden", cancel: "Bli her", danger: true })) !== null;
  });
}
