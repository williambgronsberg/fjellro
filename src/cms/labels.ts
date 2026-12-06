import type { BookingAction, ShownStatus } from "../lib/types.ts";

export const STATUS_LABEL: Record<ShownStatus, string> = {
  pending: "Venter på svar",
  confirmed: "Bekreftet",
  declined: "Avslått",
  cancelled: "Avlyst",
  expired: "Utløpt (ikke besvart)",
};

export const ACTION_LABEL: Record<BookingAction, string> = {
  confirm: "Bekreft",
  decline: "Avslå",
  cancel: "Avlys",
  markPaid: "Marker som betalt",
  markUnpaid: "Marker som ikke betalt",
};

export const ACTION_DONE: Record<BookingAction, string> = {
  confirm: "Bookingen er bekreftet.",
  decline: "Bookingen er avslått, og datoene er frigitt.",
  cancel: "Bookingen er avlyst, og datoene er frigitt.",
  markPaid: "Markert som betalt.",
  markUnpaid: "Markert som ikke betalt.",
};
