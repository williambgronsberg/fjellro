/*
 * Emails to guests. There is no mail server (no paid plan): each message is
 * saved to the outbox, and the owner sends it from their own email client
 * (mailto link or copy) and marks it sent.
 */
import { formatNok } from "../lib/core.ts";
import { formatDay } from "../lib/i18n.ts";
import { formatAccount, iban, payReference } from "../lib/payment.ts";
import type { Booking, BookingAction, Cabin, PayInfo } from "../lib/types.ts";

export type MailKind = Extract<BookingAction, "confirm" | "decline" | "cancel">;

/** "1 gjest", "2 gjester". */
const guestsText = (n: number, en: boolean) => (en ? `${n} ${n === 1 ? "guest" : "guests"}` : `${n} ${n === 1 ? "gjest" : "gjester"}`);

/** Amount, account, reference and deadline, one per line. */
function payLines(booking: Booking, pay: PayInfo, en: boolean) {
  const due = pay.dueDay === null ? "" : formatDay(pay.dueDay, booking.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return [
    `${en ? "Amount" : "Beløp"}: ${formatNok(booking.total, booking.lang)}`,
    `${en ? "Account number" : "Kontonummer"}: ${formatAccount(pay.account)}`,
    en ? `IBAN: ${iban(pay.account)}` : "",
    `${en ? "Recipient" : "Mottaker"}: ${pay.holder}`,
    `${en ? "Reference" : "Merk betalingen"}: ${payReference(booking.id)}`,
    due ? `${en ? "Pay by" : "Betal innen"}: ${due}` : "",
  ].filter(Boolean).join("\n");
}

/** Subject and body in the guest's language. statusUrl: their private booking link. */
export function guestMail(kind: MailKind, booking: Booking, cabin: Cabin | null, statusUrl: string, note: string, pay: PayInfo | null = null) {
  const en = booking.lang === "en";
  const cabinName = (en && cabin?.name.en) || cabin?.name.nb || booking.cabinId;
  const fmt = (d: number) => formatDay(d, booking.lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const stay = `${fmt(booking.checkIn)} – ${fmt(booking.checkOut)}`;
  const summary = `${en ? "Arrival" : "Ankomst"}: ${fmt(booking.checkIn)}\n${en ? "Departure" : "Avreise"}: ${fmt(booking.checkOut)}\n${guestsText(booking.guests, en)} · ${formatNok(booking.total, booking.lang)}`;
  const terms = ((en && cabin?.terms.en.payment) || cabin?.terms.nb.payment || "").trim();
  const payment = [pay ? payLines(booking, pay, en) : "", terms].filter(Boolean).join("\n\n");
  const extra = note.trim() ? `\n\n${note.trim()}` : "";

  if (en) {
    const subject = { confirm: `Confirmed: ${cabinName}`, decline: `Your request for ${cabinName}`, cancel: `Cancelled: ${cabinName}` }[kind];
    const lead = {
      confirm: `Your stay at ${cabinName} is confirmed.\n\n${summary}`,
      decline: `Thank you for your request for ${cabinName} (${stay}). Unfortunately I can't accept it, and the dates have been released.`,
      cancel: `Your booking at ${cabinName} (${stay}) has been cancelled, and the dates have been released.`,
    }[kind];
    const next = {
      confirm: `${payment ? `\n\nHow to pay:\n${payment}\n\nWhat happens next: pay as described above. I mark your booking as paid when the money has arrived, and you can see the status on your booking page.` : "\n\nWhat happens next: I will send you the payment details separately. Your booking page always shows the current status."}`,
      decline: "\n\nYou are welcome to look for other dates, or another cabin, on our website.",
      cancel: "\n\nIf you did not expect this, reply to this email and we will sort it out.",
    }[kind];
    return { subject, body: `Hi ${booking.name},\n\n${lead}${next}${extra}\n\nYour booking page: ${statusUrl}\n\nQuestions? Just reply to this email.\n\nBest regards` };
  }
  const subject = { confirm: `Bekreftet: ${cabinName}`, decline: `Forespørselen din om ${cabinName}`, cancel: `Avlyst: ${cabinName}` }[kind];
  const lead = {
    confirm: `Oppholdet ditt på ${cabinName} er bekreftet.\n\n${summary}`,
    decline: `Takk for forespørselen om ${cabinName} (${stay}). Dessverre kan jeg ikke ta imot den, og datoene er frigitt.`,
    cancel: `Bookingen din på ${cabinName} (${stay}) er avlyst, og datoene er frigitt.`,
  }[kind];
  const next = {
    confirm: `${payment ? `\n\nSlik betaler du:\n${payment}\n\nSlik går det videre: betal som beskrevet over. Jeg markerer bookingen som betalt når pengene er kommet, og du ser statusen på bookingsiden din.` : "\n\nSlik går det videre: jeg sender deg betalingsinformasjon i en egen melding. Bookingsiden din viser alltid gjeldende status."}`,
    decline: "\n\nDu er velkommen til å se etter andre datoer, eller en annen hytte, på nettstedet vårt.",
    cancel: "\n\nHar du ikke ventet dette, svar på denne e-posten, så ordner vi det.",
  }[kind];
  return { subject, body: `Hei ${booking.name},\n\n${lead}${next}${extra}\n\nBookingsiden din: ${statusUrl}\n\nSpørsmål? Svar bare på denne e-posten.\n\nVennlig hilsen` };
}

/** Only the characters that would end the address are encoded; "@" stays, as some mail programs need. */
export const mailto = (to: string, subject: string, body: string) =>
  `mailto:${to.trim().replace(/[?&#%\s,;]/g, encodeURIComponent)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
