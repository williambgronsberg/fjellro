/*
 * Lazy cover photo for a card: loads when the card is within ~400px of the
 * viewport, in the browser only. One shared IntersectionObserver for all cards.
 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { loadCover } from "../lib/data.ts";
import type { Photo } from "../lib/types.ts";

const callbacks = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | null = null;

function watch(el: Element, cb: () => void) {
  if (typeof IntersectionObserver === "undefined") return cb();
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer?.unobserve(entry.target);
        callbacks.get(entry.target)?.();
        callbacks.delete(entry.target);
      }
    },
    { rootMargin: "400px 0px" },
  );
  callbacks.set(el, cb);
  observer.observe(el);
}

/** cover: undefined while loading or not yet in view, null = no photo, else the Photo. */
export function useCover(slug: () => string) {
  const el = ref<HTMLElement | null>(null);
  const cover = ref<Photo | null | undefined>(undefined);

  onMounted(() => {
    if (!el.value) return;
    watch(el.value, () => {
      loadCover(slug()).then(
        (p) => (cover.value = p),
        () => (cover.value = null),
      );
    });
  });
  onBeforeUnmount(() => {
    if (el.value) {
      observer?.unobserve(el.value);
      callbacks.delete(el.value);
    }
  });
  /** Template ref callback: <div :ref="bind"> */
  const bind = (e: unknown) => { el.value = e instanceof HTMLElement ? e : null; };
  return { bind, cover };
}
