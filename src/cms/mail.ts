/*
 * Emails to guests. There is no mail server (no paid plan): each message is
 * saved to the outbox, and the owner sends it from their own email client
 * (mailto link or copy) and marks it sent.
 */
import { formatNok } from "../lib/core.ts";
import { formatDay } from "../lib/i18n.ts";
import type { Booking, BookingAction, Cabin } from "../lib/types.ts";

export type MailKind = Extract<BookingAction, "confirm" | "decline" | "cancel">;

/** Subject and body in the guest's language. statusUrl: their private booking link. */
export function guestMail(kind: MailKind, booking: Booking, cabin: Cabin | null, statusUrl: string, note: string) {
  const en = booking.lang === "en";
  const cabinName = (en && cabin?.name.en) || cabin?.name.nb || booking.cabinId;
  const fmt = (d: number) => formatDay(d, booking.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const stay = `${fmt(booking.checkIn)} – ${fmt(booking.checkOut)}`;
  const total = formatNok(booking.total, booking.lang);
  const payment = ((en && cabin?.terms.en.payment) || cabin?.terms.nb.payment || "").trim();
  const extra = note.trim() ? `\n\n${note.trim()}` : "";

  if (en) {
    const subject = { confirm: `Confirmed: ${cabinName}`, decline: `Your request for ${cabinName}`, cancel: `Cancelled: ${cabinName}` }[kind];
    const lead = {
      confirm: `Your stay at ${cabinName} is confirmed.\n\n${stay}\n${booking.guests} guests · ${total}`,
      decline: `Thank you for your request for ${cabinName} (${stay}). Unfortunately I can't accept it, and the dates have been released.`,
      cancel: `Your booking at ${cabinName} (${stay}) has been cancelled.`,
    }[kind];
    const pay = kind === "confirm" && payment ? `\n\nHow to pay:\n${payment}` : "";
    return { subject, body: `Hi ${booking.name},\n\n${lead}${pay}${extra}\n\nYour booking: ${statusUrl}\n\nBest regards` };
  }
  const subject = { confirm: `Bekreftet: ${cabinName}`, decline: `Forespørselen din om ${cabinName}`, cancel: `Avlyst: ${cabinName}` }[kind];
  const lead = {
    confirm: `Oppholdet ditt på ${cabinName} er bekreftet.\n\n${stay}\n${booking.guests} gjester · ${total}`,
    decline: `Takk for forespørselen om ${cabinName} (${stay}). Dessverre kan jeg ikke ta imot den, og datoene er frigitt.`,
    cancel: `Bookingen din på ${cabinName} (${stay}) er avlyst.`,
  }[kind];
  const pay = kind === "confirm" && payment ? `\n\nSlik betaler du:\n${payment}` : "";
  return { subject, body: `Hei ${booking.name},\n\n${lead}${pay}${extra}\n\nBookingen din: ${statusUrl}\n\nVennlig hilsen` };
}

export const mailto = (to: string, subject: string, body: string) =>
  `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
