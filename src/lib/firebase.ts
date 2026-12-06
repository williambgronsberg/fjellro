/*
 * Firebase app + Firestore Lite, shared by the site, the CMS and the
 * prerender. Config comes from VITE_FIREBASE_* (see .env.example). Without
 * it the app runs in test mode against the local emulators.
 * Auth is loaded separately (src/cms/session.ts), in the browser only.
 */
import { initializeApp } from "firebase/app";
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

const env = import.meta.env;

/** True without a real Firebase project: the app uses the local emulators. */
export const usingEmulator = !env.VITE_FIREBASE_PROJECT_ID;

export const firebaseConfig = usingEmulator
  ? { apiKey: "demo-api-key", authDomain: "demo-fjellro.firebaseapp.com", projectId: "demo-fjellro", appId: "demo-app" }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY as string,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string,
      projectId: env.VITE_FIREBASE_PROJECT_ID as string,
      appId: env.VITE_FIREBASE_APP_ID as string,
    };

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

const isBrowser = typeof window !== "undefined";
const local = isBrowser && ["localhost", "127.0.0.1"].includes(window.location.hostname);

/**
 * Whether reads can work here: always with a real project; with the
 * emulators only on a local page (never during the build's prerender).
 */
export const canRead = !usingEmulator || local;

if (usingEmulator && local) connectFirestoreEmulator(db, "127.0.0.1", 8085);

/** The Firestore functions src/lib/bookings.ts needs. */
export const fs: Fs = { doc, collection, runTransaction, serverTimestamp, getDoc };
