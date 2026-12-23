import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { defineConfig, loadEnv } from "vite";
import type { ViteSSGOptions } from "vite-ssg";
import { siteRoot } from "./src/lib/site-url.ts";

/*
 * BASE_PATH: where the site is served. "/" for a custom domain or local
 * preview, "/fjellro/" for williambgronsberg.github.io/fjellro/ (set by the
 * GitHub Pages workflow).
 */
const base = process.env.BASE_PATH || "/";

// Test mode (no Firebase project configured) talks to the local emulators.
const env = loadEnv(process.env.NODE_ENV === "production" ? "production" : "development", process.cwd(), "VITE_");
const emulator = !(process.env.VITE_FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID);
// Google sign-in runs in an iframe on the project's own auth domain.
// App Check (reCAPTCHA v3) hosts are only allowed when a site key is configured.
const appCheck = !emulator && !!(process.env.VITE_RECAPTCHA_SITE_KEY || env.VITE_RECAPTCHA_SITE_KEY);
const authDomain = (process.env.VITE_FIREBASE_AUTH_DOMAIN || env.VITE_FIREBASE_AUTH_DOMAIN || "").replace(/[^a-z0-9.-]/gi, "");
// The site's public address (optional). Without it: no sitemap.xml and no Sitemap line in robots.txt.
const root = siteRoot(process.env.VITE_SITE_URL || env.VITE_SITE_URL, base);

/*
 * Content Security Policy, written into every prerendered page. Inline
 * scripts (vite-ssg's hydration state) are allowed by their hash only.
 * Google sign-in needs apis.google.com, Google's token endpoints and the
 * auth iframe on <project>.firebaseapp.com. App Check needs reCAPTCHA's
 * script and iframe (google.com, gstatic.com) and the token exchange
 * endpoint. The 127.0.0.1 emulator hosts are only allowed in test-mode builds.
 */
function csp(scriptHashes: string[]) {
  return [
    "default-src 'self'",
    ["script-src 'self' https://apis.google.com" + (appCheck ? " https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/" : ""), ...scriptHashes.map((h) => `'${h}'`)].join(" "),
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com" +
      (appCheck ? " https://content-firebaseappcheck.googleapis.com https://www.google.com/recaptcha/" : "") +
      (emulator ? " http://127.0.0.1:8085 http://127.0.0.1:9099" : ""),
    "frame-src https://apis.google.com" + (authDomain ? ` https://${authDomain}` : "") +
      (appCheck ? " https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/" : "") + (emulator ? " http://127.0.0.1:9099" : ""),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/*
 * sitemap.xml: every prerendered page that has a canonical URL (pages with
 * noindex, such as the CMS, the booking status page and 404, have none),
 * with its hreflang alternates, read back from the rendered <head>.
 */
const sitemap = new Map<string, Record<string, string>>();
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
function collectSitemapEntry(html: string) {
  if (!root) return;
  const head = html.slice(0, html.indexOf("</head>"));
  if ([...head.matchAll(/<meta\b[^>]*>/g)].some((m) => attr(m[0], "name") === "robots" && /noindex/i.test(attr(m[0], "content") || ""))) return;
  const links = [...head.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]);
  const canonical = links.map((l) => (attr(l, "rel") === "canonical" ? attr(l, "href") : undefined)).find(Boolean);
  if (!canonical || !canonical.startsWith(root)) return;
  const alternates: Record<string, string> = {};
  for (const l of links) {
    const lang = attr(l, "hreflang");
    const href = attr(l, "href");
    if (attr(l, "rel") === "alternate" && lang && href?.startsWith(root)) alternates[lang] = href;
  }
  sitemap.set(canonical, alternates);
}
function writeSitemap() {
  if (!root) return;
  const urls = [...sitemap.entries()].sort(([a], [b]) => a.localeCompare(b));
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls.map(([loc, alt]) =>
      [`  <url>`, `    <loc>${loc}</loc>`, ...Object.entries(alt).map(([lang, href]) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`), `  </url>`].join("\n"),
    ),
    "</urlset>",
    "",
  ].join("\n");
  writeFileSync(resolve("dist/sitemap.xml"), xml);
  // robots.txt is only read at the root of a domain (README); the line is harmless elsewhere.
  const robots = resolve("dist/robots.txt");
  if (existsSync(robots) && !/^Sitemap:/m.test(readFileSync(robots, "utf8"))) appendFileSync(robots, `\nSitemap: ${root}sitemap.xml\n`);
  console.log(`[sitemap] ${urls.length} pages written to dist/sitemap.xml`);
}

const ssgOptions: ViteSSGOptions = {
  dirStyle: "nested",
  formatting: "none",
  beastiesOptions: false, // no inlined critical CSS: the CSP forbids inline styles
  onPageRendered(_route, html) {
    // JSON-LD (type="application/ld+json") is data, never run, so it needs no hash.
    const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)]
      .filter((m) => m[2].length > 0 && !/\btype=["']?application\/ld\+json/i.test(m[1]))
      .map((m) => "sha256-" + createHash("sha256").update(m[2]).digest("base64"));
    collectSitemapEntry(html);
    const meta = `<meta http-equiv="Content-Security-Policy" content="${csp(hashes)}">`;
    return /<meta charset="utf-8">/i.test(html) ? html.replace(/<meta charset="utf-8">/i, (m) => `${m}\n${meta}`) : html.replace("<head>", `<head>\n${meta}`);
  },
  // GitHub Pages serves /404.html for unknown paths.
  onFinished() {
    const page = resolve("dist/404/index.html");
    if (existsSync(page)) {
      renameSync(page, resolve("dist/404.html"));
      rmSync(resolve("dist/404"), { recursive: true, force: true });
    }
    writeSitemap();
  },
};

export default defineConfig({
  base,
  plugins: [vue()],
  server: { host: "127.0.0.1", port: 5173 },
  build: { target: "es2022", sourcemap: false },
  ssgOptions,
} as Parameters<typeof defineConfig>[0]);
