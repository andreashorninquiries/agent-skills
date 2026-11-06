# hitl.es design system, distilled for Paper

Source of truth: `~/OS/human-in-the-loop/hitl-design-system/BRAND-CANON.md` (visuals) and `ALIGNMENT.md` (words), plus `~/OS/human-in-the-loop/hitl/DESIGN.md` (hub cheat sheet) and the "quiet by default" rule of 2026-08-21 in `~/OS/human-in-the-loop/hitl/CLAUDE.md`. Where this file and the canon disagree, the canon wins. Where the canon is silent, do not invent; say so.

## Feel in one line

Executive sketchbook: white paper, near-black serif headlines, one electric blue accent, monospace labels in caps, thin hairlines, a faint engineering grid. Calm, precise. No gradients, no shadows, no rounded-blob UI. The only warm element is the serif.

## Tokens (created by `paper_bridge.py ensure-tokens`)

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#FFFFFF` | page ground (the default, not a "stark" choice) |
| `--color-bg-alt` | `#F7F9FC` | alternating bands, card fills, photo placeholders |
| `--color-ink` | `#111111` | headlines, primary text |
| `--color-soft` | `#525252` | body copy |
| `--color-muted` | `#6F6F6F` | mono labels, captions, nav links |
| `--color-line` | `#DDE1E6` | every hairline, border, divider |
| `--color-blue` | `#0F62FE` | AI Blue. Action only: buttons, links, the headline period |
| `--color-blue-dark` | `#0043CE` | button hover |
| `--color-blue-soft` | `#EDF5FF` | callout box fill (with 1px blue border) |
| `--color-dark` | `#161616` | the one dark band + footer |
| `--color-ink-dark` / `--color-soft-dark` / `--color-muted-dark` | `#F2EFE9` / `#8A9099` / `#78808C` | text on dark |
| `--color-neon` | `#4589FF` | blue on dark. Never `#0F62FE` on dark, never `#78A9FF` on white |
| `--font-display` / `--font-sans` / `--font-mono` | IBM Plex Serif / Sans / Mono | all three are on Google Fonts and available in Paper |

## Type ladder

| Role | Face | Size / line-height | Notes |
|---|---|---|---|
| Hero H1 | Serif 500 | 76-88 / 1.08 | sentence case, ends with a **blue period** |
| Section H2 | Serif 400 | 48-52 / 1.15 | blue period |
| Card title | Serif 400 | 32 / 40 (L) or 24 / 31 (S) | |
| Pull quote | Serif 400 | 24 / 32 | |
| Lead | Sans 400 | 21 / 31, `--color-soft` | max ~62ch |
| Body | Sans 400 | 18 / 29 (page) or 16.5 / 26 (card) | bold = ink 600 |
| Eyebrow / label | Mono 500 | 12 / 16, caps, tracking .14em, **muted** | no leading bar, no trailing rule (quiet rule) |
| Fact chip | Mono 500 | 12, caps, .10em, 1px line border, 2px radius, 9px 14px | |
| Arrow link | Mono 500 | 12, caps, .14em, **blue** | `READ IT →` |
| Wordmark | Sans 700 | 15, caps, .045em | `HUMAN IN THE LOOP`, LOOP in accent |

Hard rules: Serif never below 24px. Every serif heading has an explicit line-height and `letter-spacing: 0`. All mono is weight 500. Sans body sits at 300/400.

## Geometry

- Buttons **2px** radius everywhere. Primary: blue fill, white, Sans 600 15px, `13px 24px`. Ghost: 1px ink border. On dark: neon fill / white-50% border.
- Cards 12px radius, 1px `--color-line`, padding **44px 44px** (2-up, 3-up) or **36px 40px** (4-up). Photos 16px. Inputs 10px, 48px tall.
- Container 1180px inside 1440 (side padding 130). Section rhythm 80-96px vertical. Mobile 390: padding 24, sections 40-56.
- Hairlines everywhere, never shadows.

## Quiet by default (Andreas, 2026-08-21)

Blue is for **action** (buttons, links, active state) plus the single period in a headline. It is not a label colour. Eyebrows, step numbers, dates, category tags are muted mono. Mono is a label face, never running text. Decoration that repeats a signal already carried by type gets cut. **One primary button per band**; alternatives are quiet text links. Exception on record: the advisory hero eyebrow keeps its blue corner brackets.

## Signature devices (use sparingly, one per artboard)

1. **Blue period**: the smallest unit of the brand. Headline + blue full stop works on any surface, including socials.
2. **Loop mark**: single-stroke open loop, `viewBox 0 0 200 100`, path `M40 50 C40 26 70 26 100 50 C130 74 160 74 160 50 C160 26 130 26 100 50 C70 74 40 74 40 50`. In the lockup 30×15 blue; on the dark band 120×60 neon, stroke 4.
3. **Engineering grid**: 1px lines at 4% ink, 58px cells, faded from top-centre. Paper does not render CSS gradient masks; skip the grid or draw it as an SVG pattern at low alpha.
4. **Route chart**: hairline ground, 2.5px blue route, stations = blue dots with mono numbers, blue fill at ~7% (`#0F62FE12`, since `fill-opacity` is ignored).
5. **Numbered ladder**: `01 / 02 / 03` only when order carries information.
6. **Blue-soft callout**: `#EDF5FF` fill, 1px blue border, accent mono kicker.

## Copy register

- Plain, declarative, sentence case. Numbers as mono facts (`40,000 readers`, `Sep 1-24`, `$2,499`). No exclamation marks. **Never an em dash or en dash**; use a comma, colon, period, or ` - ` as last resort.
- Master sentence: *Human in the Loop helps professionals and organizations move from AI experimentation to AI operating capability.*
- Signature line (always closes, dark band): **AI in production, humans in the loop.**
- Ladder: *See the shift. Build the capability. Put it into operation.*
- Canonical numbers (2026-10-29): 40,000+ readers, 250K follow across platforms, 100+ AI projects, 20,000+ professionals trained, 2 books. Cohort 2: Sep 1-24, live, $2,499 / 3×$833, Build Sprint $899 (+$199/seat), enterprise seats from $12k.

## Social variants

- **Light card**: white ground, muted mono eyebrow top-left, one serif headline (≤ 8 words) with blue period, optional one-line sans sub in `--color-soft`, lockup bottom-left, mono fact or `hitl.es` bottom-right.
- **Dark card**: `#161616` ground, `#F2EFE9` type, `#4589FF` accent, same layout. Use for the cover or the last slide of a carousel, never for more than one slide in three.
