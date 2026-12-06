/*
 * Firebase app + Firestore Lite, shared by the site, the CMS and the
 * prerender. Config comes from VITE_FIREBASE_* (see .env.example). Without
 * it the app runs in test mode against the local emulators.
 * Auth is loaded separately (src/cms/session.ts), in the browser only.
 *
 * App Check (reCAPTCHA v3) starts here, in the browser, before the first
 * Firestore request, so every request carries a token once Firestore
 * enforcement is switched on in the console. It is off with the emulators:
 * they don't check tokens, and the demo project has no reCAPTCHA key.
 */
import { initializeApp } from "firebase/app";
import { CustomProvider, initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore/lite";
import type { Fs } from "./bookings.ts";

// Each variable is read by name: referencing import.meta.env as a whole would
// make Vite write every VITE_ variable into the bundle.

/** True without a real Firebase project: the app uses the local emulators. */
export const usingEmulator = !import.meta.env.VITE_FIREBASE_PROJECT_ID;

export const firebaseConfig = usingEmulator
  ? { apiKey: "demo-api-key", authDomain: "demo-fjellro.firebaseapp.com", projectId: "demo-fjellro", appId: "demo-app" }
  : {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string,
      appId: import.meta.env.VITE_FIREBASE_APP_ID as string,
    };

export const app = initializeApp(firebaseConfig);

const isBrowser = typeof window !== "undefined";
const local = isBrowser && ["localhost", "127.0.0.1"].includes(window.location.hostname);

const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
if (isBrowser && !usingEmulator && siteKey) {
  // Local dev against the real project can't pass reCAPTCHA on localhost:
  // use a debug token instead (registered in the console under App Check >
  // Manage debug tokens). true makes the SDK print a fresh one in the console.
  // Only the dev server uses the token, so a local production build never
  // writes it into dist.
  if (local) (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = (import.meta.env.DEV ? import.meta.env.VITE_APPCHECK_DEBUG_TOKEN : undefined) || true;
  initializeAppCheck(app, { provider: new ReCaptchaV3Provider(siteKey), isTokenAutoRefreshEnabled: true });
}

// The prerender (in CI, in Node) can't run reCAPTCHA. Once enforcement is on,
// its reads need a token too, or every page is prerendered without content.
// It exchanges a debug token from the APPCHECK_DEBUG_TOKEN_CI secret. That is
// read from process.env at build time only: never a VITE_ variable, so it is
// never written into the pages.
const ciDebugToken = import.meta.env.SSR && !usingEmulator ? process.env.APPCHECK_DEBUG_TOKEN_CI : undefined;
if (ciDebugToken) {
  const { projectId, appId, apiKey } = firebaseConfig;
  const url = `https://content-firebaseappcheck.googleapis.com/v1/projects/${projectId}/apps/${appId}:exchangeDebugToken?key=${apiKey}`;
  initializeAppCheck(app, {
    // No background refresh in the build: Firestore asks for a token when it
    // needs one, and a refresh timer would keep the build process alive.
    isTokenAutoRefreshEnabled: false,
    provider: new CustomProvider({
      async getToken() {
        const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ debug_token: ciDebugToken }) });
        if (!res.ok) throw new Error(`App Check debug token exchange failed: ${res.status}`);
        const { token, ttl } = (await res.json()) as { token: string; ttl: string };
        return { token, expireTimeMillis: Date.now() + parseFloat(ttl) * 1000 };
      },
    }),
  });
}

export const db = getFirestore(app);

/**
 * Whether reads can work here: always with a real project; with the
 * emulators only on a local page (never during the build's prerender).
 */
export const canRead = !usingEmulator || local;

if (usingEmulator && local) connectFirestoreEmulator(db, "127.0.0.1", 8085);

/** The Firestore functions src/lib/bookings.ts needs. */
export const fs: Fs = { doc, collection, runTransaction, serverTimestamp, getDoc };
