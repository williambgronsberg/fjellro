/*
 * How a guest pays: straight to the owner's bank account, outside the site.
 * The owner's account is private (ownerPayment/{email}). When a booking is
 * confirmed, a copy goes on the guest's own status doc, which only someone
 * with the secret link can read. Pure functions, tested in test/core.test.js.
 */
import type { OwnerPayment, PayInfo } from "./types.ts";

export const PAY_LIMITS = { holder: 80, days: 60 } as const;

export const accountDigits = (s: string) => s.replace(/[\s.]/g, "");

/** A Norwegian account number: 11 digits, the last a mod-11 check digit, so most typing mistakes are caught. */
export function validAccount(s: string): boolean {
  const d = accountDigits(s);
  if (!/^\d{11}$/.test(d) || /^0+$/.test(d)) return false;
  const sum = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2].reduce((n, w, i) => n + w * Number(d[i]), 0);
  return (11 - (sum % 11)) % 11 === Number(d[10]);
}

/** "12345678903" -> "1234 56 78903" */
export const formatAccount = (s: string) => accountDigits(s).replace(/^(\d{4})(\d{2})(\d{5})$/, "$1 $2 $3");

/** The same account as an IBAN, for guests paying from abroad. NO = 2324 in the check sum. */
export function iban(s: string): string {
  const d = accountDigits(s);
  const check = 98n - (BigInt(`${d}232400`) % 97n);
  return `NO${String(check).padStart(2, "0")}${d}`.replace(/(.{4})(?=.)/g, "$1 ");
}

/** What the guest writes on the payment, so the owner can match it to the booking. */
export const payReference = (bookingId: string) => `FJELLRO ${bookingId.slice(0, 6).toUpperCase()}`;

/** The copy stored for one booking. The deadline is never after arrival. */
export function payInfo(owner: OwnerPayment, checkIn: number, today: number): PayInfo {
  return { account: owner.account, holder: owner.holder, dueDay: owner.days === null ? null : Math.max(today, Math.min(today + owner.days, checkIn)) };
}
