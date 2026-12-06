# Status

**Live:** nothing (Pages is off; publishing needs William's go)

**Built (Vue 3 + TypeScript + vite-ssg, Firebase on Spark):**
- Public site, nb at `/` and en at `/en`: front page with the 8-layer hero, cabin list, cabin page (gallery, facts, owner's terms, availability calendar, booking form), about, contact, privacy (placeholder), guest booking-status page
- CMS at `/cms` (Google sign-in, invite-only): owners edit their cabins (texts nb + en, facts, price, cleaning fee, minimum stay, terms, photos), block nights, confirm/decline/cancel and mark paid, with an outbox of guest emails; admin also manages owners, all cabins and the page texts
- `firestore.rules` with 35 emulator tests; 9 unit tests; manual-only Pages workflow; README with setup steps

**In progress:** nothing

**Next:** William creates the Firebase project (EU) and says go to publish; real cabin texts and photos; privacy notice; `hreflang`/canonical once the domain is known; optional App Check

**Blocked / needs William:** privacy notice and cookie decision, final brand name, domain, go-ahead to publish, the Firebase project
