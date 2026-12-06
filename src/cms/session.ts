/*
 * CMS sign-in: Google only, invite-only. A user gets in when
 * members/{their email} exists (the admin creates it). firestore.rules
 * enforces every permission again; this only decides what the UI shows.
 * Firebase Auth is loaded in the browser only, when the CMS opens.
 */
import { reactive } from "vue";
import { doc, getDoc } from "firebase/firestore/lite";
import type { Auth } from "firebase/auth";
import { app, db, usingEmulator } from "../lib/firebase.ts";
import type { Member } from "../lib/types.ts";
import { errorText } from "./toast.ts";

export const session = reactive({
  /** false until the first auth state is known */
  ready: false,
  signedIn: false,
  email: "",
  name: "",
  role: "" as "" | Member["role"],
  isAdmin: false,
  /** shown on the sign-in screen */
  message: "",
  /** signed in, but not an invited member */
  denied: false,
});

let auth: Auth | null = null;
let started: Promise<void> | null = null;

export function startSession() {
  started ||= (async () => {
    const m = await import("firebase/auth");
    auth = m.getAuth(app);
    if (usingEmulator && ["localhost", "127.0.0.1"].includes(window.location.hostname)) {
      m.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    }
    m.onAuthStateChanged(auth, async (user) => {
      Object.assign(session, { signedIn: false, email: "", name: "", role: "", isAdmin: false, denied: false });
      if (!user) {
        session.ready = true;
        return;
      }
      const email = (user.email || "").toLowerCase();
      const google = user.providerData.some((p) => p.providerId === "google.com");
      if (!email || !user.emailVerified || !google) {
        session.message = "Logg inn med en Google-konto med bekreftet e-postadresse.";
        await m.signOut(auth!);
        return;
      }
      let member: Member | null = null;
      try {
        const snap = await getDoc(doc(db, "members", email));
        member = snap.exists() ? (snap.data() as Member) : null;
      } catch (err) {
        if (!String((err as { code?: string })?.code).includes("permission-denied")) {
          session.message = errorText(err);
          session.ready = true;
          return;
        }
      }
      session.email = email;
      session.signedIn = true;
      if (!member) {
        session.denied = true;
      } else {
        session.name = member.name || user.displayName || "";
        session.role = member.role;
        session.isAdmin = member.role === "admin";
      }
      session.message = "";
      session.ready = true;
    });
  })();
  return started;
}

export async function signIn() {
  await startSession();
  const m = await import("firebase/auth");
  const provider = new m.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  session.message = "";
  await m.signInWithPopup(auth!, provider);
}

export async function signOut() {
  const m = await import("firebase/auth");
  if (auth) await m.signOut(auth);
}
