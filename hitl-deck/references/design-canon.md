# hitl.es design canon (for .pptx)

The kit (`scripts/hitl_deck.js`) already encodes all of this. Read this when you
build a bespoke slide by hand, or to understand *why* a recipe looks the way it does.

## Feel in one line
Executive sketchbook: white paper, near-black serif headlines, one electric-blue
accent, monospace labels in caps, thin hairlines, generous air. Calm, precise. No
gradients, no shadows, no rounded-blob UI. The only warm element is the serif.

## Palette (only these — never add a second accent)
| Token | Hex | Use |
|---|---|---|
| bg | `FFFFFF` | page ground (the default, not a "stark" choice) |
| bgAlt | `F7F9FC` | card fills, alternating bands |
| ink | `111111` | headlines, primary text |
| soft | `525252` | body copy |
| muted | `6F6F6F` | mono labels, captions, page numbers |
| line | `DDE1E6` | every hairline, border, divider |
| blue | `0F62FE` | AI Blue. **Action only**: the headline period, links, a key number |
| blueDark | `0043CE` | hover / deeper accent |
| blueSoft | `EDF5FF` | callout / chip fill (with a 1px blue border) |
| dark | `161616` | the dark band: cover and the last slide only |
| inkDark / softDark / mutedDark | `F2EFE9` / `8A9099` / `78808C` | text on dark |
| neon | `4589FF` | blue on dark. Never `#0F62FE` on dark |

## Type ladder
| Role | Face | Size | Notes |
|---|---|---|---|
| Cover H1 | Serif 500 | 54 | sentence case, ends in a **blue period** |
| Section title | Serif | 52 | blue period |
| Slide headline | Serif | 30-40 | a claim, not a label; blue period |
| Pull quote | Serif | 38-40 | |
| Body / lead | Sans | 14-18, soft | one idea, max ~62ch |
| Eyebrow / label | Mono 500 | 12.5, caps, tracked, **muted** | no leading bar, no trailing rule |
| Fact number | Serif | 40-46 | the number that matters |
| Wordmark | Sans 700 | 11, caps | `HUMAN IN THE LOOP`, LOOP in accent |

Hard rules: serif never below 24px; every serif heading ends in one blue period;
all mono is muted caps and is a **label** face, never running text.

## Geometry
- 16:9 wide canvas: **13.333in × 7.5in**. Side margin `MX = 0.85`.
- Cards: 1px `line` border, `bgAlt` fill, ~12px radius feel (use `roundRect` for chips).
- Hairlines everywhere; **never** shadows, and **never** a decorative bar or edge stripe.
- Dark is bookends only: the cover and the very last slide (coda, or the close when
  there is no coda). Everything in between, including section dividers and quotes, is
  white (Andreas, 2026-09-08). Rhythm comes from layout variety, not dark slides.
- The wordmark is always loop mark + `HUMAN IN THE LOOP`; the kit's `wordmark()` draws both.

## The blue period, and the #1 render gotcha
The single most brand-defining unit is a serif headline ending in a blue `.`. In
pptx, if the coloured period is a separate run on a headline that **wraps**, the
period orphans onto its own line. So multi-line headlines/quotes are always set as
**stacked single-line boxes** (the kit's `stack()` / the `headlineLines` and
`quoteLines` options), with the blue period only on the final line. Single-line
headlines can use the inline `headline()` helper safely.

## Copy register
Plain, declarative, sentence case. Numbers as mono/serif facts (`38,000 readers`,
`Sep 1-24`, `$2,499`). No exclamation marks. **Never an em dash or en dash** — use a
comma, colon, period, or ` · ` (middot) as a separator. Signature line that can close
a dark band: **AI in production, humans in the loop.**

## pptxgenjs footguns the kit already handles (watch for them in bespoke code)
- Hex colours never take `#` and never 8 digits — `"0F62FE"`, not `"#0F62FE"` (an 8-digit
  alpha hex corrupts the file). For translucency use `transparency: 0-100`.
- Never share one options/`shadow` object across two `add*` calls — build a fresh object each time.
- `rectRadius` only works on `roundRect`, not `rect`. Gradients aren't supported (use an image).
- Every `addText` needs `isTextBox: true`. Text boxes have internal padding — set `margin: 0`
  when aligning text to a shape or line at the same x.
- Bulleted lists: `bullet: { code: "2022" }` per item + `breakLine: true`; space with `paraSpaceAfter`,
  not `lineSpacing`. Never a literal `•` in the text.
- On a stacked bar/column, `dataLabelPosition` must be `ctr`/`inEnd`/`inBase`, never `outEnd`.
- Speaker notes: `slide.addNotes("...")`, plain text, once per slide.
