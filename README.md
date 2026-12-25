# Fjellro

A booking site for mountain cabins in Norway. Norwegian (bokmål) at `/`, English at `/en`.
Guests find a cabin, pick dates in the calendar and send a booking request without an account.
Cabin owners manage their cabins, prices, terms, photos, calendar and bookings in a small CMS at `/cms`.

- **Front end:** Vue 3 + TypeScript, built with Vite. Public pages are prerendered with vite-ssg, so they work as plain HTML for search engines and load fast.
- **Data and sign-in:** Firebase Auth (Google) and Cloud Firestore on the free Spark plan. There is no server of our own. All access control lives in [`firestore.rules`](firestore.rules) and is tested against the emulator.
- **Hosting, for now:** GitHub Pages, published by hand (see [Publishing](#publishing)). The long-term plan is William's own server.

## Run it locally

You need Node 24 and Java 21 or newer (for the Firebase emulators; on macOS: `brew install openjdk`).

```sh
npm install
npm run emulators   # terminal 1: Firestore + Auth emulators, UI on http://127.0.0.1:4000
npm run seed        # terminal 2: ~150 demo cabins with photos, an admin, owners and bookings
npm run dev         # terminal 2: the site on http://127.0.0.1:5173
```

With no Firebase config, the app runs in **test mode** against the local emulators, and the CMS shows a yellow banner.
To sign in, go to `/cms` and choose "Add new account" in the emulator's Google popup. Use `admin@fjellro.test` (administrator) or `eier@fjellro.test` (cabin owner; `eier2@`, `eier3@` and `eier4@fjellro.test` own the rest of the demo catalogue).

### Demo data

`scripts/seed-emulator.ts` clears the emulator and writes:

- the hand-written cabins `fjellbu`, `sjohytta` and the unpublished draft `vinterstua`
- the demo catalogue from `scripts/demo-cabins/part-1.json` … `part-3.json` (50 cabins each), spread over the four demo owners
- up to 5 photos per published cabin from `scripts/demo-photos/` (openly licensed; `node scripts/demo-photos/fetch.mjs` downloads them into `cache/`). The cover matches the cabin's category, then come more exteriors and 1–2 interiors. The choice is fixed per slug, and each photo is used as a cover as rarely as the pool allows. Each photo carries its credit ("Foto: name, licence").
- a few bookings and owner-blocked nights on about 15 cabins

Every record is checked against the same limits as `firestore.rules` before anything is written; a bad record stops the seed and names its slug. Missing cabin or photo files are skipped with a warning, so the seed always runs. `SEED_DEMO_DIR=/some/dir npm run seed` reads `demo-cabins/` and `demo-photos/` from another folder.

| Command | What it does |
|---|---|
| `npm test` | Unit tests and the security-rules tests (starts its own emulator; stop `npm run emulators` first) |
| `npm run typecheck` | `vue-tsc` over the whole app |
| `npm run build` | Type check, build and prerender into `dist/` |
| `npm run preview` | Serve `dist/` |
| `npm run layers` | Regenerate the hero's SVG layers (see [`hero/README.md`](hero/README.md)) |

## How it fits together

```
src/
  main.ts, routes.ts, App.vue   entry, routes (nb + en twins), page shell
  views/site/                   public pages: front page, cabins, cabin, about, contact, privacy, booking status
  views/cms/                    the CMS (Norwegian only)
  components/                   hero, calendar, booking form, gallery, terms …
  lib/core.ts                   pure booking logic: days, week docs, holds, prices, validation
  lib/bookings.ts               the booking transactions (create, confirm/decline/cancel, block nights)
  lib/data.ts                   public reads + useAsyncData (prerender, then refresh in the browser)
  cms/                          CMS session, reads/writes, mail templates, photo resizing
firestore.rules                 who may read and write what
test/                           unit tests and emulator rules tests
scripts/seed-emulator.ts        demo data for the emulators
```

**Bookings.** Each night of a cabin lives in a week document (`availability/{cabin}_{week}`).
A booking request is one transaction that writes the booking, its public status document and the week documents.
The rules check that the three agree, that the nights were free (or held by an expired request), and that the price matches the cabin's price.
Two guests can't take the same night: the second transaction sees the first one's write and fails.
A pending request holds its dates for 72 hours. Expiry is worked out when the data is read, since there is no server to run a timer.
The guest's status page lives under its own random key, not the booking id: booking ids are visible in the public night documents.
Who owns a cabin is kept in a private document (`cabinOwners/{slug}`), readable only by that owner and the admin, so owners' sign-in emails never appear on the public site.
Access to a cabin's bookings, nights and outbox always follows its current owner: if the admin moves a cabin, the old owner loses access at once.
The owner confirms or declines in the CMS. Payment happens outside the site: the guest sees the owner's payment instructions once the stay is confirmed, and the owner marks it paid.
Each owner saves their account number once, under CMS → **Betaling** (`ownerPayment/{email}`, private). Confirming copies it to the guest's secret status page and the email, with amount, reference and deadline.

**Emails.** The free plan can't send email. Messages to guests are queued in the CMS **Utboks** (outbox). The owner opens each one in their own mail program, sends it and marks it sent.

**App Check.** In the browser, the site starts [App Check](https://firebase.google.com/docs/app-check) with reCAPTCHA v3 before its first database request, so scripts that don't run the real site can be refused. It is off with the emulators.

**Catalogue.** Each cabin has a `category` (7 keys) and a `region` (15 keys), from the fixed lists in [`src/lib/catalog.ts`](src/lib/catalog.ts), and an optional position `geo: {lat, lng}` (for structured data; the site shows no map) inside mainland Norway (`GEO_BOUNDS`). `""` and `null` mean "not set". The rules check the same lists and box, so a new key goes into both files. Cabins saved before these fields existed are still read and booked as before (`normalizeCabin()` fills the blanks); the CMS writes all three on the next save.

**Photos.** These are resized in the browser and stored in Firestore: a 640 px thumbnail plus a full-size copy under 1 MB. Cloud Storage needs the paid plan. Each photo has alt text in both languages and an optional credit line (up to 300 characters).

## Setting up the real Firebase project

Do these once in the [Firebase console](https://console.firebase.google.com/), on the **Spark (free)** plan:

1. Create a project. Choose an **EU** Firestore location (`eur3`, or `europe-west1`) when creating the database. It can't be changed later.
2. **Authentication → Sign-in method:** enable **Google**.
3. **Authentication → Settings → Authorized domains:** add `williambgronsberg.github.io` (and the custom domain later).
4. **Project settings → Your apps:** add a Web app. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `.env.local` (see [`.env.example`](.env.example)) for local builds, and into the GitHub repository variables for publishing. These values are public by design; the rules protect the data.
5. Deploy the rules and indexes: `npx firebase deploy --only firestore --project <project-id>` (after `npx firebase login`).
6. Make yourself admin: in **Firestore → Data**, create the document `members/<your-google-email-in-lowercase>` with fields `role: "admin"` and `name: "<your name>"`. After that, invite owners from **CMS → Eiere**.

### App Check (William decided to turn it on, 2026-12-06)

7. Create a **reCAPTCHA v3** key at [google.com/recaptcha/admin](https://www.google.com/recaptcha/admin): type "Score based (v3)", domain `williambgronsberg.github.io` (plus the custom domain later). Copy the **site key** and the **secret key**.
8. **Firebase console → App Check → Apps:** register the web app with the **reCAPTCHA** provider and paste the secret key.
9. Set the site key as the repository variable `VITE_RECAPTCHA_SITE_KEY` (and in `.env.local` for local builds). It is public, like the other values. Optional: without it the workflow still publishes, with App Check off (and a warning in the run).
10. **For the prerender:** under **App Check → Apps → ⋮ → Manage debug tokens**, add a token named "GitHub Actions" and store it as the repository **secret** (not variable) `APPCHECK_DEBUG_TOKEN_CI`. The build uses it only while prerendering; it never ends up in the pages. Without it, once enforcement is on, pages are prerendered without cabin content (they still load it in the browser, but search engines see less).
11. Publish, use the site for a few days, then check **App Check → APIs → Cloud Firestore**: the metrics should show nearly all requests as verified. **Only then** press **Enforce** for Cloud Firestore. Enforcing earlier would lock out real visitors if something is misconfigured.

For local dev against the real project, reCAPTCHA doesn't work on localhost. Register a second debug token for yourself and put it in `.env.local` as `VITE_APPCHECK_DEBUG_TOKEN`. Only the dev server (`npm run dev`) uses it; production builds leave it out. Never put a debug token in a repository variable: anyone holding it passes App Check.

The privacy notice must mention that reCAPTCHA (Google) runs on the site.

## Publishing

Publishing is **manual** and needs William's go-ahead. The workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) never runs on push.

1. In the GitHub repo: **Settings → Pages → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables:** add `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` and `VITE_RECAPTCHA_SITE_KEY`. Under **Secrets**, add `APPCHECK_DEBUG_TOKEN_CI` (see App Check above). Optionally add `BASE_PATH`: it defaults to `/fjellro/`; use `/` with a custom domain. Optionally add `VITE_SITE_URL`, the site's public address with scheme and host only (for example `https://williambgronsberg.github.io`, or the custom domain once it is decided; `BASE_PATH` is added to it). With it, every public page gets a canonical link, `hreflang` links between Norwegian and English, `og:url` and a share image (`public/og-image.jpg`), and the build writes `sitemap.xml` and a `Sitemap:` line in `robots.txt`. Without it these are left out rather than pointing at a guessed address. Change it, and publish again, when the domain changes.
3. **Actions → Publish to GitHub Pages → Run workflow.**

Run it again after publishing or renaming a cabin, so that cabin gets its own prerendered page. Until then the page still works: it loads in the browser.

## What would need the paid Blaze plan

Nothing in the current site. These would need it later:

- Automatic emails (Cloud Functions or the Trigger Email extension)
- Expiring holds and reminders on a timer (scheduled functions)
- Photos in Cloud Storage instead of Firestore
- Server-side rate limits beyond App Check

## Known limits

- A stay can be at most 28 nights: one booking touches at most 5 week documents, inside the rules' per-request limits.
- A guest can't withdraw a request themselves. They ask the owner, or the request lapses after 72 hours.
- App Check makes scripted fake requests much harder, not impossible: reCAPTCHA v3 scores can be fooled. Fake requests still lapse after 72 hours, and the owner can decline them.
- `robots.txt` only works at the root of a domain, so under `/fjellro/` it has no effect. The private pages (`/cms`, booking status) carry `noindex` instead.

## Security review

An independent review checked the rules, the booking flow and the CMS (2026-12-05), with a recheck after the fixes.

| # | Finding | Status |
|---|---|---|
| 1 | Guest status link used the public booking id | Fixed: separate random status key |
| 2 | Owner's sign-in email readable on published cabins | Fixed 2026-12-06: owner kept in private `cabinOwners/{slug}` |
| 3 | Full-size photos could be listed in bulk | Fixed: get-only |
| 4 | No App Check: scripted fake requests | Done 2026-12-06 in code (reCAPTCHA v3). Enforcement is switched on in the console, see App Check above |
| 5 | Guests could choose any booking id | Fixed: auto-id shape only |
| 6 | Mailto parameters in guest emails | Fixed: stricter email pattern, encoded links |
| 7 | Photos of unpublished cabins were public | Fixed |
| 8 | Old owner kept access to bookings after a cabin moved | Fixed 2026-12-06: access follows the cabin's current owner |
| 9 | CMS could be framed (clickjacking) | Fixed |
| 10 | Status key in the URL path; `robots.txt` has no effect under `/fjellro/` | Mostly fixed 2026-12-23: new links carry the key in the fragment (`/bestilling/#key`), which never reaches the server; links sent before that still use the path and redirect. Private pages carry `noindex` |
| 11 | Wrong expiry shown to the guest | Fixed |

## Legal text still needed (William)

The site has marked placeholders. Nothing here is legal advice.

- **Privacy notice** (`/personvern`, `/en/privacy`; edit in CMS → Sidetekster). It must cover:
  - what is collected (name, email, phone, message, dates)
  - why (to handle the booking request)
  - that the data is stored with Google Firebase in the EU and shared with the cabin's owner
  - that Google reCAPTCHA runs on the site (App Check) to keep out automated abuse
  - how long it's kept
  - how to get access or deletion
  - who the data controller is (the site or each owner)
- **Each owner's terms:** cancellation, deposit, payment and house rules. Owners write their own per cabin. The CMS offers an example template marked "not legal advice".
- **Cookie consent:** to confirm. The site sets no tracking or analytics cookies, and Firebase Auth stores a sign-in session in the browser only for CMS users. That is usually treated as strictly necessary, but William should decide.
