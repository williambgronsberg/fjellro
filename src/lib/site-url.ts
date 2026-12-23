/*
 * The site's public address, from the optional VITE_SITE_URL setting.
 * Used by the pages (canonical, hreflang, og:url, og:image, JSON-LD) and by
 * the build (sitemap.xml, robots.txt). No dependencies: vite.config.ts
 * imports it too.
 */

/**
 * The absolute URL of the site's start page, ending in "/", or null when no
 * (valid) address is set. Only the origin of `raw` is used; the base path
 * (BASE_PATH, e.g. "/fjellro/") is added, so both "https://fjellro.no" and
 * "https://williambgronsberg.github.io/fjellro/" give the right result.
 * https only (http is allowed for localhost and 127.0.0.1 for local testing).
 */
export function siteRoot(raw: string | undefined, base: string): string | null {
  const value = (raw || "").trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
  const path = `/${(base || "/").replace(/^\/+|\/+$/g, "")}/`.replace(/\/{2,}/g, "/");
  return url.origin + path;
}
