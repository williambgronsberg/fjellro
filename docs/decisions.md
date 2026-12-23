# Decisions

| Date | Decision | Why | Decided by |
|---|---|---|---|
| 2026-12-05 | Multiplane hero with 8 layers, title between layers | Depth and polish on the first screen | William |
| 2026-12-05 | Self-hosted on William's server, no managed platforms | Owner preference | William |
| 2026-12-05 | Static HTML/CSS/vanilla JS, no framework or build step | Smallest thing that meets the bar; nothing to install on the server | Chief of Staff (dev-build) |
| 2026-12-05 | Hero layers are generated SVG illustrations (hero/generate-layers.mjs), not paid image generation | No spend; reproducible; same canvas as future photo layers | Chief of Staff (dev-build) |
| 2026-12-05 | Design tokens in styles/tokens.css: dawn/fjord/pine palette, ember accent | First design system; every colour in the page comes from it | Chief of Staff (dev-build) |
| 2026-12-05 | System font stacks (Iowan Old Style/Palatino display, system-ui body), no web fonts | No third-party font requests, no new dependency | Chief of Staff (dev-build) |
| 2026-12-05 | Norwegian at /, English at /en/, as separate static pages | Norwegian default; each language gets its own URL | Chief of Staff (dev-build) |
| 2026-12-05 | Focus ring uses ink on light backgrounds, ember on dark | Ember is under 3:1 on the light sky | Chief of Staff (dev-build) |
| 2026-12-05 | Hero copy written in-house (nb + en), no claims about cabins | Placeholder until cabin facts exist | Chief of Staff (dev-build) |
| 2026-12-05 | Independent review by a Claude reviewer instead of the Codex reviewer seat | Codex seat's model (gpt-6-astra) doesn't run on the ChatGPT account | William |
| 2026-12-05 | Hero crops from the bottom (≤12%) on wide/short screens; headline sized by width and height | Review found the mountains covering the button at 1366×657 and on short phones | Chief of Staff (dev-build) |
| 2026-12-05 | Hero copy nearly still (--k .9), fading from 30% to 75% of the hero | So the nearer mountains visibly slide over the title, as asked | Chief of Staff (dev-build) |
| 2026-12-05 | .mcp.json kept out of git with the other agent tooling | It configures local agent tools, not the site | Chief of Staff (dev-build) |
| 2026-12-05 | Code published as public GitHub repo williambgronsberg/fjellro; commits use his GitHub noreply email | He asked for a new public repo without his personal email in history | William |
| 2026-12-05 | CLAUDE.md and other agent instructions kept out of git (removed from all history, stay on disk) | Agent instructions are local working notes, not part of the public code | William |
| 2026-12-05 | **For now:** host on GitHub Pages with Firebase Auth (Google) + Cloud Firestore on the free Spark plan; customer data in Firebase (EU location). Long-term goal stays self-hosting | Get a working site without running a server; an exception to the self-hosting rule, not a change to it | William |
| 2026-12-05 | No Blaze plan, no Cloud Functions, no SMTP: hold expiry computed at read time, guest emails go to an outbox the owner sends by hand | Stay on the free plan | William |
| 2026-12-05 | Publishing to Pages only by a manual workflow (`workflow_dispatch`); Pages stays off until William says go | First publish is William's call | William |
| 2026-12-05 | Payment happens outside the site; payment instructions shown after the owner confirms; owner marks "paid" by hand | No payment provider for now | William |
| 2026-12-05 | Owners write their own terms per cabin (cancellation, deposit, payment, house rules; nb + en); guest must accept; booking stores a terms snapshot + version; example template marked "not legal advice" | Owners are the contracting party | William |
| 2026-12-05 | Owners set nightly NOK price + optional cleaning fee; pending requests hold dates 72 h | Simple pricing; owners have time to answer | William |
| 2026-12-05 | Only the owner or admin can cancel a confirmed booking | Keep cancellations with the contracting party | William |
| 2026-12-05 | firebase-tools and @firebase/rules-unit-testing approved as devDependencies | Emulator and rules tests | William |
| 2026-12-05 | Rewrite the whole front end (public pages + CMS) in Vue 3 + TypeScript with Vite; public pages prerendered with vite-ssg. Approved deps: vue, vue-router, vite, @vitejs/plugin-vue, typescript, vue-tsc, vite-ssg (+ firebase and test tools). Supersedes "no framework or build step" | Owner preference | William |
| 2026-12-05 | @unhead/vue declared explicitly: it is vite-ssg's own head library (useHead), treated as part of vite-ssg's API, no extra library | vite-ssg needs it as a peer | Chief of Staff (dev-build), flagged to William |
| 2026-12-05 | typescript pinned to ~6.0 | vue-tsc 3.4 not confirmed with the native TypeScript 7 | Chief of Staff (dev-build) |
| 2026-12-05 | Authorization only in firestore.rules, tested with the emulator (35 tests); client treated as untrusted | No server on the free plan | Chief of Staff (dev-build) |
| 2026-12-05 | No double booking via one transaction over the booking, its status doc and per-week night docs; rules cross-check them with getAfter | Firestore transactions + rules give atomicity without a server | Chief of Staff (dev-build) |
| 2026-12-05 | Stays capped at 28 nights | Keeps one booking within 5 week docs and the rules' request limits | Chief of Staff (dev-build) |
| 2026-12-05 | Photos resized in the browser and stored in Firestore (640 px thumb + full ≤ 900 kB) | Cloud Storage needs Blaze | Chief of Staff (dev-build) |
| 2026-12-05 | CMS in Norwegian only; public site nb + en | Owners are Norwegian; halves the copy | Chief of Staff (dev-build) |
| 2026-12-05 | CSP as a meta tag with hashes for vite-ssg's state script; no inline styles; emulator hosts only in test builds | Pages can't set headers | Chief of Staff (dev-build) |
| 2026-12-05 | Recommend Firestore location eur3 (or europe-west1) | Customer data stays in the EU | Chief of Staff (dev-build), for William to pick at project creation |
| 2026-12-06 | Close findings #2 and #8: the cabin's owner moves from the public cabin doc to a private `cabinOwners/{slug}` doc (owner + admin read; admin writes); bookings, outbox and nights are authorized through the cabin's current owner, and bookings/outbox no longer store an owner email | Owner emails stay private; a moved cabin's old owner loses access at once | William ("go on, finish"), design by Chief of Staff (dev-build) |
| 2026-12-06 | Turn on App Check with reCAPTCHA v3 from the existing `firebase` package; site key from `VITE_RECAPTCHA_SITE_KEY`; enforcement for Firestore switched on in the console only after the metrics show real traffic carries tokens | Limits scripted fake booking requests (finding #4) | William |
| 2026-12-06 | App Check is off with the emulators (they don't check tokens; the demo project has no reCAPTCHA key); local dev against the real project uses a debug token from `.env.local` | Tests and local runs keep working without weakening production | Chief of Staff (dev-build) |
| 2026-12-06 | The CI prerender exchanges an App Check debug token from the optional `APPCHECK_DEBUG_TOKEN_CI` secret (process.env, build time only, never in the pages) | Otherwise enforcement would prerender every page without content, hurting search | Chief of Staff (dev-build) |
| 2026-12-06 | Firebase project `fjellro-7443c` (created by William, Spark plan), Firestore `(default)` in `eur3`; web app "Fjellro web"; rules and indexes deployed; public web config set as repository variables | Needed to publish; EU location as required | William (project), Chief of Staff (setup) |
| 2026-12-06 | Publish without reCAPTCHA for now: `VITE_RECAPTCHA_SITE_KEY` is optional in the workflow, which warns when it is missing; App Check stays off until the key is set | William wants the site live before setting up reCAPTCHA | William |
| 2026-12-20 | Cabins get `category` (7 keys), `region` (15 keys) and `geo` {lat, lng} or null; all three required on every write, `""`/null = not set; firestore.rules checks the same key lists and a Norway bounding box (lat 57.5–71.5, lng 4.0–31.5) as `src/lib/catalog.ts` | Filters and a map for a catalogue of ~150 cabins, with the server enforcing the vocabulary | Chief of Staff (catalog) |
| 2026-12-20 | Cabins saved before the catalogue fields stay valid for reading and booking; the CMS normalises them and writes the fields on the next save (no migration script) | Production cabins keep working without touching live data | Chief of Staff (catalog) |
| 2026-12-20 | Photos get an optional `credit` string (≤ 300 characters), editable in the CMS as "Kreditering" | Openly licensed demo photos must name photographer and licence | Chief of Staff (catalog) |
| 2026-12-20 | The emulator seed loads ~150 demo cabins from `scripts/demo-cabins/*.json` and real photos from `scripts/demo-photos/`, validates them against the rules' limits first, spreads them over four demo owners and picks photos deterministically per slug with covers reused as rarely as possible; local emulator only | A realistic catalogue to design and test against, reproducible on every run | Chief of Staff (catalog) |
| 2026-12-21 | Design manual (claude.ai design system "Fjellro") is the reference for the brand: logo, the 8 hero layers, painted thumbnail style, footer | One place for the look, matching the live site | William |
| 2026-12-21 | Instrument Serif (display) and Manrope (body), self-hosted as Latin-subset woff2 (~67 kB) with the old system stacks as fallback. Supersedes "System font stacks, no web fonts" | Matches the logo; self-hosting keeps the rule of no third-party font requests | William ("implement it") |
| 2026-12-21 | Display text at weight 400 everywhere (Instrument Serif has one weight); card and tile names use the new `--text-title` size | Avoid faux bold; the face runs small | Claude |
| 2026-12-21 | Header uses the logo (FjellroLogo.vue, outlined SVG in currentColor); new footer: painted fjord with the logo, link columns on `--color-forest`, ground line | From the design manual | William |
| 2026-12-21 | Front page in the thumbnail style: centred section heads (mark, ember eyebrow, title with the last word in italic, like the hero headline), grounds sinking from night to forest above the footer, category tiles fall back to the painted fjord tinted by category | Make the whole front page match the logo and thumbnail | William |
| 2026-12-23 | Guest status link moves the key into the URL fragment (`/bestilling/#key`); old `/bestilling/<key>` links redirect client-side | The page can be prerendered (no 404 flash on Pages) and the key never reaches server logs (finding #10) | Chief of Staff (finish) |
| 2026-12-23 | Rules `today()` = UTC + 1 h; client uses `todayOslo()` | Never refuse a valid Oslo "today"; residual summer window (00–01) only reachable by bypassing the site, owner can decline | Chief of Staff (finish) |
| 2026-12-23 | Email pattern (rules + client) also refuses `,` and `;` | Hardening against extra mailto recipients | Chief of Staff (finish) |
| 2026-12-23 | Listings date search reads the public `availability` weeks with one range query, cached 5 min per week, no rules change | Useful search on the free plan; nothing new exposed | Chief of Staff (finish) |
| 2026-12-23 | Canonical, hreflang, og:url/og:image and sitemap only when `VITE_SITE_URL` is set; no guessed domain | Domain not decided yet | Chief of Staff (finish) |
| 2026-12-23 | Privacy notice published as a visibly marked draft with blanks for William; no invented contact details anywhere | Legal text and contact details are William's call | Chief of Staff (finish), William to approve |
| 2026-12-23 | Publish the finished site and deploy the updated rules | William: "push to prod", "go ahead" | William |
