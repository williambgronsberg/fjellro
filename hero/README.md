# Multiplane hero

Eight layers stacked back to front, with the headline between layer 4 and layer 5,
so the nearer mountains slide over it as you scroll.

| # | File | What it is | Scroll lag `--k` | Pointer `--shift` |
|---|---|---|---|---|
| 1 | `public/hero/layers/01-sky.svg` | Dawn sky (the only opaque layer) | 0.90 | 0px |
| 2 | `public/hero/layers/02-sun.svg` | Low sun glow, high cloud | 0.80 | 6px |
| 3 | `public/hero/layers/03-far-peaks.svg` | Distant snow peaks | 0.62 | 10px |
| 4 | `public/hero/layers/04-mist.svg` | Valley mist | 0.50 | 18px |
| – | `.hero__copy` in the page | Eyebrow, headline, lead, button | 0.90 | 12px |
| 5 | `public/hero/layers/05-mid-mountains.svg` | Mountain range, low in the middle | 0.34 | 20px |
| 6 | `public/hero/layers/06-near-ridge.svg` | Forested ridge | 0.20 | 28px |
| 7 | `public/hero/layers/07-cabin-hill.svg` | Hillside with the lit cabin | 0.10 | 36px |
| 8 | `public/hero/layers/08-foreground.svg` | Framing spruces and ground | 0 | 48px |

`--k` is the share of the scroll a layer lags behind (1 = stays put, 0 = moves with the page).
The values sit inline on each layer in `index.html` and `en/index.html`. The copy is nearly
still (0.90) so layers 5–8 rise over it as you scroll; it holds full strength to 30% of the
hero's height, fades out by 75%, and is then hidden so it can't be focused.

## Fitting the copy above the mountains

The scene is bottom-anchored. On wide or short screens it would scale to the width and push
the mountains up into the headline, so the layer box grows to the scene's natural height and
crops up to 12% from the bottom instead (see the comment in `src/styles/hero.css`). The headline size
also scales with viewport height, and narrow phones get a taller hero. Checked with no overlap
of headline, lead or button at rest from 320×568 to 3440×1440, including short screens
(1366×657, 1280×720, 390×664 with Safari toolbars, 844×390 landscape).

## Files

- `src/styles/hero.css`: layout, depth movement, intro, reduced-motion rules.
- `src/components/HeroScene.vue`: renders the layers and writes `--sy`, `--progress`, `--px` and `--py` on the stage.
- `generate-layers.mjs`: draws the eight SVGs. Run `node hero/generate-layers.mjs`.
  The fixed `SEED` makes the output reproducible; change it to reroll the shapes.

## Swapping in photo layers

The current layers are illustrated stand-ins. A replacement layer must:

- be the same canvas: **1600 × 1000**, with the subject **anchored to the bottom edge**
  (the page usually crops from the top and sides; on wide or short screens it also crops up
  to 12% from the bottom, so keep important detail above y = 880);
- be transparent above its own silhouette (all except the sky);
- extend solid to the bottom edge, so nothing behind shows through when it moves;
- keep the middle of layers 5–8 at or below today's lines (layer 5's middle stays below about
  y = 570), then re-check the fit at short and narrow screens: a higher line can cover the
  headline or button at rest;
- keep layer 8's bottom band in `--color-night` (#0f1d24), so it blends into the section below.

Export WebP or AVIF (with a PNG fallback if needed) and change the `src` in both pages.

## Palette

SVG images can't read CSS variables, so the generator repeats the token values from
`src/styles/tokens.css`: snow `#f6f3ec`, mist `#dfe6e8`, dawn-high `#c3d3da`, dawn-low `#f1e1c8`,
sun `#f7d9a8`, ice `#a9bcc6`, fjord `#6f8b9b`, slate `#3f5866`, pine `#1f3833`,
night `#0f1d24`, ember `#e9a45c`. If a token changes, change it in the generator too and rerun it.

## Motion and accessibility

- Layers rise into place once they've decoded (about 1.6 s). With JavaScript off the scene shows
  still at once; if the script fails to load, the scene appears after 3 s without the intro.
- Pointer sway applies only to a mouse (`hover: hover` and `pointer: fine`).
- `prefers-reduced-motion: reduce` turns off the intro, the scroll depth and the pointer sway,
  and follows live changes to the setting.
- Layers are decorative (`alt=""`, `pointer-events: none`). The headline is real text.
