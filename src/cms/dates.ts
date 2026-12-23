/* Calendar days in the CMS are counted in Europe/Oslo, the cabins' own time. */
import { DAY_MS, todayOslo } from "../lib/core.ts";

/** Today in Oslo as a day number (core.ts owns the rule). */
export const osloToday = (nowMs = Date.now()) => todayOslo(nowMs);

/** A confirmed stay that has not ended yet (the departure day still counts). One rule for the overview numbers and the list they link to. */
export const isUpcoming = (b: { checkOut: number; shown: string }, today: number) => b.shown === "confirmed" && b.checkOut >= today;

/** "2026-12" for a day number. */
export const monthKey = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 7);

/** "desember 2026" for a "2026-12" key. */
export const monthLabel = (key: string) =>
  new Intl.DateTimeFormat("nb-NO", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));
