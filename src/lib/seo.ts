/*
 * Per-page <head> for search engines and link previews: title, description,
 * Open Graph and Twitter tags, and, when the site's address is known
 * (VITE_SITE_URL), canonical + hreflang links, og:url and og:image.
 * Without VITE_SITE_URL nothing that needs an absolute URL is written:
 * better no canonical than one pointing at a guessed domain.
 *
 * JSON-LD goes in a <script type="application/ld+json">. That is a data
 * block, never executed, so the CSP does not apply to it (vite.config.ts
 * leaves it out of the script hashes). unhead escapes "<" in JSON scripts;
 * jsonLd() escapes it too, so cabin text can't close the tag or open a comment.
 */
import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useHead } from "@unhead/vue";
import { routeName, strings } from "./i18n.ts";
import { siteRoot } from "./site-url.ts";
import type { Lang } from "./types.ts";

export const SITE_NAME = "Fjellro";
/** Absolute URL of the start page ("…/"), or null when VITE_SITE_URL is not set. */
export const SITE_ROOT = siteRoot(import.meta.env.VITE_SITE_URL, import.meta.env.BASE_URL);
/** The share image in public/ (1200 × 630). */
const OG_IMAGE = { path: "og-image.jpg", width: 1200, height: 630, type: "image/jpeg" };
const OG_LOCALE: Record<Lang, string> = { nb: "nb_NO", en: "en_GB" };
const DESCRIPTION_MAX = 160;

/** Absolute URL of a path inside the site ("/hytter/" → "https://…/hytter/"), or null. */
export const absoluteUrl = (path: string) => (SITE_ROOT ? SITE_ROOT + path.replace(/^\/+/, "") : null);

/** Pages are prerendered as <path>/index.html, so their address ends in "/". */
const withSlash = (path: string) => (path.endsWith("/") ? path : `${path}/`);

/** Shorten to a search-snippet length at a word boundary. */
export function clip(text: string, max = DESCRIPTION_MAX): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).replace(/[\s,.;:–-]+$/, "")}…`;
}

/** JSON for a <script type="application/ld+json">, safe inside HTML. */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export interface PageMeta {
  title: MaybeRefOrGetter<string>;
  description: MaybeRefOrGetter<string | undefined>;
  /** False for a page that should not get a canonical URL (e.g. a cabin that doesn't exist). Default true. */
  indexable?: MaybeRefOrGetter<boolean>;
  /** Structured data for this page, or null. */
  structuredData?: MaybeRefOrGetter<Record<string, unknown> | null>;
}

/** The public URLs of the current page in both languages, or null (no site address, or a private page). */
export function usePageUrls(indexable: MaybeRefOrGetter<boolean> = true) {
  const route = useRoute();
  const router = useRouter();
  return computed(() => {
    const page = route.meta.page;
    if (!SITE_ROOT || !page || route.meta.noindex || !toValue(indexable)) return null;
    const of = (lang: Lang) => absoluteUrl(withSlash(router.resolve({ name: routeName(page, lang), params: route.params }).path)) as string;
    return { nb: of("nb"), en: of("en") };
  });
}

export function usePageMeta(meta: PageMeta) {
  const route = useRoute();
  const lang = computed<Lang>(() => (route.meta.lang === "en" ? "en" : "nb"));
  const urls = usePageUrls(() => (meta.indexable === undefined ? true : toValue(meta.indexable)));
  const description = computed(() => {
    const d = toValue(meta.description);
    return d ? clip(d) : undefined;
  });
  const image = SITE_ROOT ? absoluteUrl(OG_IMAGE.path) : null;
  const other = computed<Lang>(() => (lang.value === "en" ? "nb" : "en"));

  useHead({
    title: () => toValue(meta.title),
    meta: [
      { name: "description", content: () => description.value },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:type", content: "website" },
      { property: "og:title", content: () => toValue(meta.title) },
      { property: "og:description", content: () => description.value },
      { property: "og:locale", content: () => OG_LOCALE[lang.value] },
      { property: "og:locale:alternate", content: () => OG_LOCALE[other.value] },
      { property: "og:url", content: () => urls.value?.[lang.value] },
      { property: "og:image", content: image || undefined },
      { property: "og:image:type", content: image ? OG_IMAGE.type : undefined },
      { property: "og:image:width", content: image ? String(OG_IMAGE.width) : undefined },
      { property: "og:image:height", content: image ? String(OG_IMAGE.height) : undefined },
      { property: "og:image:alt", content: () => (image ? strings[lang.value].seo.ogImageAlt : undefined) },
      { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
    ],
    link: () => {
      const u = urls.value;
      if (!u) return [];
      return [
        { rel: "canonical", href: u[lang.value] },
        { rel: "alternate", hreflang: "nb", href: u.nb },
        { rel: "alternate", hreflang: "en", href: u.en },
        { rel: "alternate", hreflang: "x-default", href: u.nb },
      ];
    },
    script: () => {
      const data = meta.structuredData ? toValue(meta.structuredData) : null;
      return data ? [{ type: "application/ld+json", key: "structured-data", innerHTML: jsonLd(data) }] : [];
    },
  });
  return { urls, lang };
}
