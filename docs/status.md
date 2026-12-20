# Status

**Live:** going live at https://williambgronsberg.github.io/fjellro/ (William said publish, 2026-12-06); Firebase project `fjellro-7443c`, Firestore in eur3

**Built (Vue 3 + TypeScript + vite-ssg, Firebase on Spark):**
- Public site, nb at `/` and en at `/en`: front page with the 8-layer hero, cabin list, cabin page (gallery, facts, owner's terms, availability calendar, booking form), about, contact, privacy (placeholder), guest booking-status page
- CMS at `/cms` (Google sign-in, invite-only): owners edit their cabins (texts nb + en, facts, price, cleaning fee, minimum stay, terms, photos), block nights, confirm/decline/cancel and mark paid, with an outbox of guest emails; admin also manages owners, all cabins and the page texts
- `firestore.rules` with 41 emulator tests; 9 unit tests; manual-only Pages workflow; README with setup steps
- Security review: 10 of 11 findings closed (#2 owner email private, #8 access follows current owner, #4 App Check in code, all 2026-12-06); #10 open (low)

**In progress:** branch `catalog-150-cabins` (local, not committed): categories, regions and map position per cabin (rules + CMS + 44 rules tests), cabins page with filters, search, sort and a Norway map, editorial front page (featured, categories, regions), cabin page with photo credits, locator map and related cabins; 150 demo cabins + 431 openly licensed photos for the emulator only (`node scripts/demo-photos/fetch.mjs`, then `npm run seed`)

**Next:** William creates the reCAPTCHA v3 key and registers App Check (App Check is off until then); after a few days of traffic he switches on App Check enforcement for Firestore; real cabin texts and photos; privacy notice; `hreflang`/canonical once the domain is known

**Blocked / needs William:** privacy notice (must now also mention reCAPTCHA) and cookie decision, final brand name, domain, Google sign-in, authorized domain, admin member doc and Pages source (console steps)
