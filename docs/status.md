# Status

**Live:** nothing (Pages is off; publishing needs William's go)

**Built (Vue 3 + TypeScript + vite-ssg, Firebase on Spark):**
- Public site, nb at `/` and en at `/en`: front page with the 8-layer hero, cabin list, cabin page (gallery, facts, owner's terms, availability calendar, booking form), about, contact, privacy (placeholder), guest booking-status page
- CMS at `/cms` (Google sign-in, invite-only): owners edit their cabins (texts nb + en, facts, price, cleaning fee, minimum stay, terms, photos), block nights, confirm/decline/cancel and mark paid, with an outbox of guest emails; admin also manages owners, all cabins and the page texts
- `firestore.rules` with 40 emulator tests; 9 unit tests; manual-only Pages workflow; README with setup steps
- Security review: 10 of 11 findings closed (#2 owner email private, #8 access follows current owner, #4 App Check in code, all 2026-12-06); #10 open (low)

**In progress:** nothing

**Next:** William creates the Firebase project (EU), the reCAPTCHA v3 key and App Check registration, and says go to publish; after a few days of traffic he switches on App Check enforcement for Firestore; real cabin texts and photos; privacy notice; `hreflang`/canonical once the domain is known

**Blocked / needs William:** privacy notice (must now also mention reCAPTCHA) and cookie decision, final brand name, domain, go-ahead to publish, the Firebase project
