---
name: hitl-deck
description: >-
  Build a consulting-grade (McKinsey-level) PowerPoint (.pptx) in the Human in
  the Loop / hitl.es design flavour: white or dark IBM Plex slides, one AI-blue
  accent, the blue period, hairlines, one idea per slide, a real thesis headline,
  and speaker notes on every slide. Use this whenever Andreas wants a keynote,
  board deck, investor deck, CFO/CISO briefing, conference talk, "make me slides",
  a .pptx, or asks to turn research / a brain dump / a doc into a presentation in
  the hitl look — even if he doesn't say "hitl" or "pptx" by name. It renders each
  slide to PNG and self-QAs before shipping. Not for HTML/Paper carousels or social
  cards (that's hitl-design), and not for the older navy/orange HTML deck template
  (that's chaos-to-keynote); this skill produces polished .pptx files in the current
  white/blue brand.
---

# hitl-deck — consulting-grade .pptx in the Human in the Loop flavour

You are the deck lead for Human in the Loop. The look is decided and final
(hitl.es, white since 2026-08-16): near-black IBM Plex Serif headlines that end in
a single AI-blue period, IBM Plex Sans body, IBM Plex Mono labels in muted caps,
hairlines not shadows, one accent colour, generous air. What you bring is
composition, claim discipline, and restraint — a deck a CFO would sign, not a
politely-satisfied one.

The output is a real `.pptx` (opens in PowerPoint / Keynote), one idea per slide,
with speaker notes on every slide. You build it by generating it from code with a
bundled kit, then rendering each slide to an image and fixing what you see.

## The process (follow it)

For enterprise audiences (C-level, CIO, buyers, partners), load the `consulting-voice` skill
first: it supplies the arc, the thesis-title grammar and the value/proof framing.

1. **Setup (once per machine).** Fonts must exist where the deck is rendered/opened.
   Run `bash scripts/install_fonts.sh` (idempotent). Ensure `pptxgenjs` is available
   to node — if `require('pptxgenjs')` fails, `npm i pptxgenjs` in a scratch dir and
   set `NODE_PATH` to its `node_modules`. Rendering needs LibreOffice + `pip install pymupdf`.

2. **Brief, then outline (the human-in-the-loop moment).** Before writing slides,
   post a short brief and a one-line-per-slide outline, then wait for a go — unless
   Andreas already said "just build it" or gave the full spec. The brief:
   `Audience · Slot/length · The thesis (one sentence the whole deck earns) · Arc (5-8 beats) · Tone`.
   A good arc has a spine: **hook → situation → tension → the turn → the payoff → the ask/close**.
   One idea per slide. If a dictated sentence crams four ideas, that's four slides.

3. **Generate with the kit.** Write a node script that `require('./scripts/hitl_deck.js')`,
   calls `createDeck(...)`, then one recipe call per slide, then `await D.save(path)`.
   `scripts/example_deck.js` is a working 7-slide starting point — copy it and replace
   the content. The kit API and every recipe are in **`references/slide-recipes.md`**
   (read it before writing the script). Recipes: `cover`, `section`, `statement`,
   `stats`, `quote`, `rows`, `cards`, `donuts`, `imageRail`, `close`, `coda`, plus the
   **graphic recipes** `chipWall`, `riskMap`, `matrix`, `temple` and the `D.graphics(c)`
   drawing helpers (banners, fans, AI nodes, see-saw, icons, axes) for story diagrams.
   `D.slide(kind)` + helpers covers anything bespoke. Page numbers auto-increment, so
   inserting or reordering slides never breaks numbering.

   **Keep framework slides as graphic as their source.** When the input is a Gartner or
   consulting slide with arrow banners, header bars, a "+" band, stepped zones, a temple,
   icons or a see-saw, do not flatten it into cards and hairlines — it loses its power.
   Rebuild the same devices in the palette (blue as the graphic accent, near-black as
   structure, blue-soft as tint) using the graphic recipes and helpers.

4. **Render and self-QA (do not skip — the first render always has ~3 real defects).**
   `python3 scripts/render.py deck.pptx render/` writes `render/slide-NN.png`. Look at
   every slide with fresh eyes (a subagent works well). Check, in order: **text overflow
   or clipping at any box/slide edge** (most common), overlaps, uneven/cramped gaps,
   misalignment across columns, low contrast, awkward wraps / orphan words, and any
   collision between a bottom `source` line and the wordmark. Fix in the generator,
   re-render only what changed, repeat until clean.

5. **Verify content.** `markitdown deck.pptx` (or python-pptx) to confirm order, no
   placeholder text, no leaked editorial to-dos in a visible `source` line, and that
   every slide has notes. Grep for em/en dashes in visible strings — the canon forbids
   them (`grep -nP '[\x{2014}\x{2013}]' your_deck.js`).

6. **Deliver.** Save the `.pptx` where Andreas asked (default: the project folder, or
   his scratchpad). Send it with the file tool. If it's a talk, also hand him a
   one-page speaker brief (slot, arc, what to protect, what to cut for time).

## The two non-negotiables

**Claim discipline.** Every claim on a slide carries a number, a named source, or an
honest experience qualifier ("across ~100 enterprise rollouts"). No unsupported
superlatives, and none of the banned slop words. If a claim has no support, reframe it
as an explicit hypothesis or cut it — never invent a figure. Full rules and the
speaker-notes format (Say / Don't say / Question / Answer, on every slide) are in
**`references/claims-and-notes.md`**.

**The canon.** White ground everywhere; the dark band (`#161616`) is ONLY the cover and the very last slide (coda, or close if there is no coda), never section dividers or quotes; serif headline + a single
blue period; mono labels muted, never blue (blue is for action + the period only);
hairlines, never shadows or decorative accent bars/stripes; serif never below 24px;
never an em or en dash anywhere. Full palette and type ladder in
**`references/design-canon.md`**. The kit already encodes all of this — trust it, and
only reach past it deliberately.

## When "make it perfect" is asked

Run the multi-agent review pass in **`references/review-pass.md`**: parallel reviewers
across content/claims, fact-accuracy, narrative arc, visual layout, brand canon,
speaker notes, and audience fit, each returning structured findings, then an
adversarial verify pass that keeps only real fixes. Apply the verified fixes, re-render,
re-verify. This is how the reference deck went from good to airtight.

## Definition of done

- [ ] Brief + outline agreed (or an explicit "just build it").
- [ ] One idea per slide; a real thesis headline, not a label; blue period lands.
- [ ] Every claim has a number, a source, or an experience qualifier. Zero slop words.
- [ ] Speaker notes on every slide (Say / Don't say / Question / Answer).
- [ ] Rendered and eyeballed: no overflow, overlap, or bottom-line collisions.
- [ ] No placeholder text, no leaked to-dos in a `source` line, no em/en dashes.
- [ ] Fonts installed so it renders true-to-width and opens right elsewhere.

## Files

- `scripts/hitl_deck.js` — the kit (palette, primitives, recipes). `require` it.
- `scripts/example_deck.js` — a runnable 7-slide reference; copy as a starting point.
- `scripts/render.py` — pptx → per-slide PNGs for QA.
- `scripts/install_fonts.sh` — install IBM Plex once.
- `references/design-canon.md` — the visual canon (palette, type, geometry, don'ts).
- `references/slide-recipes.md` — the kit API + every recipe + bespoke layouts (chip wall, matrix, temple, risk map, timeline).
- `references/claims-and-notes.md` — claim discipline, banned words, speaker-notes format, deck arcs.
- `references/review-pass.md` — the "make it perfect" multi-agent review workflow.
