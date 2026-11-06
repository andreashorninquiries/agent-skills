# Why the canvas is built this way

Measured from the live surfaces on 2026-09-07. Re-measure before changing any number here.

## Where the thumbnail actually appears

| Surface | Aspect it crops to | Rendered width | What is kept from a 1200x630 master |
|---|---|---|---|
| hitl.es/newsletter, 3-up archive card | 3:2 | **350px** | centre **945x630** - 127px lost on each side |
| hitl.es/newsletter, lead card | 16:9 | 627px | centre 1120x630 - 40px lost each side |
| beehiiv web post + email hero | as uploaded | ~600-800px | everything |
| LinkedIn / OG / Slack unfurl | 1.91:1 | ~552px | everything |
| X summary_large_image | 2:1 | ~500px | 1200x600, 15px lost top and bottom |
| Slack / X compact | 1:1 | ~230px | centre 630x630 - the lockup gets cut, accepted |

Source: `hitl.es/newsletter` stylesheet - `.arch-img{aspect-ratio:16/9}`,
`.arch-card .arch-img{aspect-ratio:3/2}`, `.arch-cards{grid-template-columns:repeat(3,1fr);
gap:40px}` inside `--max: 1180px` with 24px padding, so a card is (1180-48-80)/3 = 350px.
All of them use `object-fit: cover`, which is a centre crop.

## The consequences, which are the whole design

**1. The safe zone is 945px wide, not 1200.** Everything that must survive lives between
x=128 and x=1072. The renderer enforces this by rendering a second probe pass with the
decorative mark hidden and measuring the ink bounding box.

**2. The scale factor that matters is 0.37, not 0.29.** The 350px card shows the 945px-wide
centre crop, so master px * (350/945) = screen px. A 96px headline is 35px on the card. A
26px mono eyebrow is 9.6px, which is decoration, not information.

**3. 34px is the floor.** 34px master = 12.6px on the card, which is the smallest thing a
person will actually read there. The auto-fit script may shrink display type down to its
per-layout minimum but never past 34px; if the copy still does not fit, the page paints a
magenta flag in the corner and the checker fails the render. The fix is always fewer words.

**4. The decorative mark is cropped off the right edge on purpose.** It sits at
`right:-372px` so only its left lobe bleeds in. Any larger and it reads as clip-art
infinity; any further in and it collides with the headline. It is optional (`mark: false`
by default) because whitespace beats decoration at 350px.

**5. The square crop is not defended.** At 1:1 the lockup is cut. That is accepted: the
compact unfurl is rare and the alternative is centred copy, which the canon forbids.

## Rendering

Chrome headless renders at `--force-device-scale-factor=2` (2400x1260) and Pillow
downsamples with LANCZOS to 1200x630. Direct 1x rendering visibly degrades serif stems.
Fonts are base64 woff2 inside the HTML, so there is no network dependency and no silent
fallback to Times.

## The legibility gate

`ocr/legibility.swift` (compiled on first use to `ocr/legibility`) runs Apple Vision's
`VNRecognizeTextRequest` over a real 350x233 downscale of the 3:2 crop. The checker requires
at least 60% of the headline words to come back. It is a proxy, not a truth, but it has
caught every "looked fine at 100%, unreadable in the archive" case so far.
