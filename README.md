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
npm run seed        # terminal 2: demo cabins, an admin, an owner and two bookings
npm run dev         # terminal 2: the site on http://127.0.0.1:5173
```

With no Firebase config, the app runs in **test mode** against the local emulators, and the CMS shows a yellow banner.
To sign in, go to `/cms` and choose "Add new account" in the emulator's Google popup. Use `admin@fjellro.test` (administrator) or `eier@fjellro.test` (cabin owner).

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
The owner confirms or declines in the CMS. Payment happens outside the site: the guest sees the owner's payment instructions once the stay is confirmed, and the owner marks it paid.

**Emails.** The free plan can't send email. Messages to guests are queued in the CMS **Utboks** (outbox). The owner opens each one in their own mail program, sends it and marks it sent.

**Photos.** These are resized in the browser and stored in Firestore: a 640 px thumbnail plus a full-size copy under 1 MB. Cloud Storage needs the paid plan.

## Setting up the real Firebase project

Do these once in the [Firebase console](https://console.firebase.google.com/), on the **Spark (free)** plan:

1. Create a project. Choose an **EU** Firestore location (`eur3`, or `europe-west1`) when creating the database. It can't be changed later.
2. **Authentication → Sign-in method:** enable **Google**.
3. **Authentication → Settings → Authorized domains:** add `williambgronsberg.github.io` (and the custom domain later).
4. **Project settings → Your apps:** add a Web app. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `.env.local` (see [`.env.example`](.env.example)) for local builds, and into the GitHub repository variables for publishing. These values are public by design; the rules protect the data.
5. Deploy the rules and indexes: `npx firebase deploy --only firestore --project <project-id>` (after `npx firebase login`).
6. Make yourself admin: in **Firestore → Data**, create the document `members/<your-google-email-in-lowercase>` with fields `role: "admin"` and `name: "<your name>"`. After that, invite owners from **CMS → Eiere**.

**Optional, recommended once live:** turn on [App Check](https://firebase.google.com/docs/app-check) with reCAPTCHA Enterprise to make scripted spam requests harder. It's free at this scale and needs no code beyond a few lines in `src/lib/firebase.ts`.

## Publishing

Publishing is **manual** and needs William's go-ahead. The workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) never runs on push.

1. In the GitHub repo: **Settings → Pages → Source: GitHub Actions**.
2. **Settings → Secrets and variables → Actions → Variables:** add `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_APP_ID`. Optionally add `BASE_PATH`: it defaults to `/fjellro/`; use `/` with a custom domain.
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
- Without App Check, a script could fill the calendar with fake requests. They lapse after 72 hours, and the owner can decline them.
- If a cabin moves to another owner, its existing bookings stay with the old owner.
- An owner's sign-in email is stored on their published cabins and is readable by anyone. Moving it to a private document is the recommended next change.
- `robots.txt` only works at the root of a domain, so under `/fjellro/` it has no effect. The private pages (`/cms`, booking status) carry `noindex` instead.

## Legal text still needed (William)

The site has marked placeholders. Nothing here is legal advice.

- **Privacy notice** (`/personvern`, `/en/privacy`; edit in CMS → Sidetekster). It must cover:
  - what is collected (name, email, phone, message, dates)
  - why (to handle the booking request)
  - that the data is stored with Google Firebase in the EU and shared with the cabin's owner
  - how long it's kept
  - how to get access or deletion
  - who the data controller is (the site or each owner)
- **Each owner's terms:** cancellation, deposit, payment and house rules. Owners write their own per cabin. The CMS offers an example template marked "not legal advice".
- **Cookie consent:** to confirm. The site sets no tracking or analytics cookies, and Firebase Auth stores a sign-in session in the browser only for CMS users. That is usually treated as strictly necessary, but William should decide.
