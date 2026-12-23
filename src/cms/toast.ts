/* One polite status message for the whole CMS, plus readable error text. */
import { reactive } from "vue";

export const toast = reactive({ text: "", tone: "ok" as "ok" | "error", visible: false });
let timer: ReturnType<typeof setTimeout> | undefined;

export function notify(text: string, tone: "ok" | "error" = "ok") {
  Object.assign(toast, { text, tone, visible: true });
  clearTimeout(timer);
  timer = setTimeout(() => (toast.visible = false), 5000);
}

/** Readable Norwegian text for a Firestore / Auth error. */
export function errorText(err: unknown): string {
  const code = String((err as { code?: string })?.code || "");
  if (code.includes("permission-denied")) return "Lagringen ble avvist: du har ikke tilgang, eller noen verdier er ugyldige.";
  if (code.includes("unavailable") || code.includes("network")) return "Fikk ikke kontakt med databasen. Sjekk nettforbindelsen.";
  if (code.includes("popup-closed") || code.includes("cancelled-popup")) return "Innloggingen ble avbrutt.";
  if (code.includes("popup-blocked")) return "Nettleseren blokkerte innloggingsvinduet. Tillat popup-vinduer for denne siden.";
  if (code.includes("unauthorized-domain")) return "Dette domenet er ikke godkjent for innlogging i Firebase.";
  if (code.includes("failed-precondition") || code.includes("aborted")) return "Noen andre endret dette samtidig. Last inn på nytt og prøv igjen.";
  if (!code && err instanceof Error && err.message) return err.message;
  return "Noe gikk galt. Prøv igjen.";
}

/** Run a save; report the outcome. Returns the result, or undefined on failure.
 * Functions that return nothing must return `true` (see api.ts), so that
 * `result !== undefined` always means success. */
export async function attempt<T>(fn: () => Promise<T>, done: string | null = "Lagret."): Promise<T | undefined> {
  try {
    const r = await fn();
    if (done) notify(done);
    return r;
  } catch (err) {
    console.error(err);
    notify(errorText(err), "error");
    return undefined;
  }
}

export const dateTime = (ms: number | null | undefined) =>
  ms ? new Intl.DateTimeFormat("nb-NO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Oslo" }).format(new Date(ms)) : "–";
