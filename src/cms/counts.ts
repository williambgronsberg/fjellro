/* Small numbers for the navigation: bookings waiting for an answer, emails not yet sent. */
import { reactive } from "vue";
import { effectiveStatus } from "../lib/core.ts";
import { myBookings, myOutbox } from "./api.ts";

export const counts = reactive({ waiting: 0, unsent: 0 });
let last = 0;

/** Refresh at most every 15 seconds, unless forced (after an action). */
export async function refreshCounts(force = false) {
  if (!force && Date.now() - last < 15000) return;
  last = Date.now();
  try {
    const [bookings, outbox] = await Promise.all([myBookings(), myOutbox()]);
    counts.waiting = bookings.filter((b) => effectiveStatus(b) === "pending").length;
    counts.unsent = outbox.filter((m) => !m.sentAt).length;
  } catch (err) {
    console.error(err);
  }
}
