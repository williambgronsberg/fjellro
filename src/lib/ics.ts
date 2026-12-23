/*
 * A calendar file (iCalendar, RFC 5545) for one stay, built in the browser:
 * no server, no dependency. Pure functions, so they are testable in Node.
 * The event is an all-day event: from the arrival day to the departure day
 * inclusive (DTEND is exclusive in iCalendar, so it is the day after).
 */
import { isoFromDay } from "./core.ts";

export interface IcsStay {
  /** Stable id, so adding the file twice updates the same event. */
  uid: string;
  summary: string;
  description?: string;
  location?: string;
  /** Day numbers (see core.ts). */
  checkIn: number;
  checkOut: number;
  /** When the file is made (ms since 1970); only for DTSTAMP. */
  nowMs?: number;
}

/** Escape TEXT values: backslash, semicolon, comma and newlines. */
const text = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u0085\u2028\u2029]/g, " ").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
const compactDate = (day: number) => isoFromDay(day).replace(/-/g, "");

/** Lines longer than 75 bytes are folded: CRLF and one space (RFC 5545 3.1). Never splits a multi-byte character. */
export function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function buildIcs(stay: IcsStay): string {
  const stamp = new Date(stay.nowMs ?? Date.now()).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fjellro//Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${stay.uid.replace(/[^A-Za-z0-9@.-]/g, "")}@fjellro`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compactDate(stay.checkIn)}`,
    `DTEND;VALUE=DATE:${compactDate(stay.checkOut + 1)}`,
    `SUMMARY:${text(stay.summary)}`,
    ...(stay.description ? [`DESCRIPTION:${text(stay.description)}`] : []),
    ...(stay.location ? [`LOCATION:${text(stay.location)}`] : []),
    "TRANSP:OPAQUE",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** A file name that is safe on every system: "fjellro-<name>.ics". */
export const icsFileName = (name: string) =>
  `fjellro-${String(name).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "opphold"}.ics`;

/** Browser only: offers the file as a download. */
export function downloadIcs(fileName: string, ics: string) {
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
