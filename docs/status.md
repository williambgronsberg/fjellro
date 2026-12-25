# Status

**Live:** going live at https://williambgronsberg.github.io/fjellro/ (William said publish, 2026-12-06); Firebase project `fjellro-7443c`, Firestore in eur3

**Built (Vue 3 + TypeScript + vite-ssg, Firebase on Spark):**
- Public site, nb at `/` and en at `/en`: front page with the 8-layer hero, cabin list, cabin page (gallery, facts, owner's terms, availability calendar, booking form), about, contact, privacy (placeholder), guest booking-status page
- CMS at `/cms` (Google sign-in, invite-only): owners edit their cabins (texts nb + en, facts, price, cleaning fee, minimum stay, terms, photos), block nights, confirm/decline/cancel and mark paid, with an outbox of guest emails; admin also manages owners, all cabins and the page texts
- `firestore.rules` with 41 emulator tests; 9 unit tests; manual-only Pages workflow; README with setup steps
- Security review: 10 of 11 findings closed (#2 owner email private, #8 access follows current owner, #4 App Check in code, all 2026-12-06); #10 open (low)

**Finished 2026-12-23 (branch `finish-site`, merged to `main`):** listings with date search (stay totals on cards), filter sheet, chips, bedrooms filter, map with clusters/zoom/pan; cabin page with sticky book bar (phone) and sticky aside (desktop), price breakdown, calendar that explains refused days, gallery lightbox and swipe; guest status page at `/bestilling/#key` (never 404s, old links redirect) with deadline, breakdown, next steps and .ics; Oslo-time "today" in client and rules; CMS fixes (6 silent-success bugs), unsaved-changes guard, mobile CMS, search/filters at 150-cabin scale, upcoming arrivals, monthly numbers, CSV, role change, bulk cabin move, accessible dialogs; sticky header, real footer, home search + how-it-works, finished About/Contact, draft privacy notice; per-page meta, Open Graph, JSON-LD, sitemap (needs `VITE_SITE_URL`), icons + manifest. 46 rules tests, 14 unit tests

**2026-12-26 (branch `booking-cards`):** step-by-step booking card, maps removed, shorter area and cabin lists

**Next:** set `VITE_SITE_URL` (repository variable) for canonical/hreflang/sitemap/share image; fill in contact details and approve the privacy draft in CMS → Sidetekster; William creates the reCAPTCHA v3 key and registers App Check (App Check is off until then); after a few days of traffic he switches on App Check enforcement for Firestore; real cabin texts and photos; privacy notice; `hreflang`/canonical once the domain is known

**Blocked / needs William:** privacy notice (must now also mention reCAPTCHA) and cookie decision, final brand name, domain, Google sign-in, authorized domain, admin member doc and Pages source (console steps)
