import { createHash } from "node:crypto";
import { existsSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import vue from "@vitejs/plugin-vue";
import { defineConfig, loadEnv } from "vite";
import type { ViteSSGOptions } from "vite-ssg";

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

const ssgOptions: ViteSSGOptions = {
  dirStyle: "nested",
  formatting: "none",
  beastiesOptions: false, // no inlined critical CSS: the CSP forbids inline styles
  onPageRendered(_route, html) {
    const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
      .filter((m) => m[1].length > 0)
      .map((m) => "sha256-" + createHash("sha256").update(m[1]).digest("base64"));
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
  },
};

export default defineConfig({
  base,
  plugins: [vue()],
  server: { host: "127.0.0.1", port: 5173 },
  build: { target: "es2022", sourcemap: false },
  ssgOptions,
} as Parameters<typeof defineConfig>[0]);
