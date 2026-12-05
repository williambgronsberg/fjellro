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
