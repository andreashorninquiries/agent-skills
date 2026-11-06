# Artboard recipes

All sizes in px. Create with `create_artboard` (native) or `paper_bridge.py artboard <name> <w> <x> <y>`; keep 120px between artboards. Page-type artboards end with `height: fit-content`; fixed-size social artboards keep their height.

| Format | Size | Structure (top to bottom) | Kit |
|---|---|---|---|
| LinkedIn carousel (PDF document post) | 1080 × 1350 per slide, 5-8 slides | cover (dark or light) → one idea per slide → last slide = CTA | `slide()` per artboard, `heading(size 88-96, lh ~1.05)`, eyebrow with `01 / 06` counter |
| LinkedIn / X single image | 1200 × 627 | eyebrow, headline ≤ 8 words, one sub line, lockup + fact | `slide(pad 80)` |
| Square social | 1080 × 1080 | as above, headline 84-96 | `slide(pad 96)` |
| OG / link preview | 1200 × 630 | headline + lockup, nothing else | `slide(pad 80)` |
| Newsletter header (beehiiv) | 1200 × 400 | lockup left, mono issue label right, one serif line | `slide(pad 64)`, footer row off |
| Webinar / Zoom slide | 1920 × 1080 | eyebrow, headline 120/128, sub 32, lockup bottom-left, slide counter bottom-right | `slide(pad 128)` |
| Web hero only | 1440 × fit | `nav()` + hero band | `section()` |
| Web page | 1440 × fit | `nav()` → hero → bands → `closing_band()` → `footer()` | `section()` per band, side padding 130 |
| Mobile page | 390 × fit | same bands stacked, padding 24, buttons full width (342) | `section(pad "40px 24px")` |

## Carousel rules (the live-demo default)

1. Cover: eyebrow (topic · date), headline 88-96px serif with blue period, one sub line, lockup. Dark cover is allowed; then slides 2-N are light and the CTA slide is dark again.
2. One idea per slide: eyebrow = slide number + section (`02 · The mental model`), headline 64-72px, up to 3 lines of 24/34 sans or a 3-item mono list. Never more than ~35 words on a slide.
3. Proof slide: 2-4 `number()` figures in a row.
4. CTA slide: signature line via `heading_dark`, one primary button label as text (`hitl.es/webinar`), lockup.
5. Footer row on every slide: lockup left (scale 1.4), `n / N` mono right.
6. Export: `export` each slide at scale 2 as PNG (LinkedIn wants a PDF: `export_combined_pdf` with all slide node ids, ordered by canvas position, so place slides left to right).

## Web page rules

- Artboard is a flex column; every band is `width:{artboard width}px` and carries its own side padding (130 desktop, 24 mobile).
- Nav 72px with hairline; hero 96-112px top padding; bands 80px; closing band 96px; footer 36/32.
- Alternate `--color-bg` and `--color-bg-alt` bands with hairlines on the alt band.
- One primary button per band.
