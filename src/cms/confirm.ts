/*
 * An accessible replacement for window.confirm: one <dialog> (CmsConfirm.vue,
 * mounted once in CmsLayout) opened with showModal(), so focus is trapped,
 * Escape cancels and the page behind is inert. Resolves to null when
 * cancelled, otherwise to the optional message the owner typed.
 */
import { reactive } from "vue";

export type ConfirmOptions = {
  title: string;
  text: string;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  /** Label for an optional free-text field; leave out for none. */
  noteLabel?: string;
};

export const dialog = reactive({ open: false, note: "", options: null as ConfirmOptions | null });
let resolver: ((v: string | null) => void) | null = null;

export function askConfirm(options: ConfirmOptions): Promise<string | null> {
  resolver?.(null);
  Object.assign(dialog, { open: true, note: "", options });
  return new Promise((resolve) => (resolver = resolve));
}

export function closeConfirm(accepted: boolean) {
  dialog.open = false;
  resolver?.(accepted ? dialog.note.trim() : null);
  resolver = null;
}
