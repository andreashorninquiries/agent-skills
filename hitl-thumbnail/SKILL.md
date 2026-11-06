---
name: hitl-thumbnail
description: Design the thumbnail / cover image for a Human in the Loop newsletter issue in the hitl.es design system, and prove it works both tiny (the 350px archive card) and large (beehiiv, LinkedIn, OG). Renders a 1200x630 master plus a crop-proof sheet showing every real display size, and hard-fails on copy that will turn to mush when small. Trigger on "/hitl-thumbnail", "thumbnail for the newsletter", "cover image for this issue", "make a thumbnail", "beehiiv thumbnail", "the image for the post", "Newsletter-Thumbnail", or any request for the picture that sits on top of a newsletter issue or its archive card.
---

# HITL newsletter thumbnail

**Default since 2026-09-14: one abstract motif per issue, no text.** Andreas: "einfach nur logo, keine
Schrift oder so ... jedes Mal anderes Motiv". The thumbnail is a single geometric drawing, 400px, centred on
white, 1200x630, drawn fresh for the issue's argument: ink `#111111` strokes 3 to 6px plus ONE blue
`#0f62fe` element, no words, no wordmark, no icons, no gradients. Worked examples in
`hitl-brand-assets/thumbnails/hitl-thumb-only-*`: accelerating lines ("nobody is slowing down"), nested
shrinking frames ("the frontier gets smaller"), a fence with one gap ("entry barrier"). Render with a
plain HTML page (`#c` 1200x630 flex-centred, the svg at 400px) and playwright, host on the asset host,
`edit_post thumbnail_image_url`. Everything below describes the headline-card mode, used only on request.


One image, five sizes, all of them the client's choice, none of them yours. The thumbnail
gets cropped to 3:2 at 350px on hitl.es/newsletter, to 16:9 at 627px as the lead card, and
shown full at 1200x630 in beehiiv, on LinkedIn and in every link preview. **Design for the
350px card. The big version takes care of itself.**

That single rule is why this skill exists and why it refuses work that violates it.

## The loop

1. **Get the material.** Issue title, the one thing it argues, one number if there is one,
   and any screenshot or diagram from the issue. If Andreas drops only a title, write the
   headline yourself and show it to him with the render, do not stop to ask.
2. **Pick a layout** (table below).
3. **Write the headline.** This is the actual work. It is not the issue title. It is the
   hook, six words or fewer.
4. **Render:** `python3 ~/.claude/skills/hitl-thumbnail/render.py spec.json -o OUTDIR`
5. **Look at the proof sheet with the Read tool.** Not optional. The machine checks catch
   the measurable failures; the 350px card, the squint panel and the grayscale panel are
   there for your eyes. Ask: does the hook still land at 350px, or is it just a gray block?
6. **Iterate** until it passes and looks right, then hand over the master PNG and the proof.

Render two or three candidate headlines in one pass (a JSON array renders them all) rather
than perfecting one. Show the best, mention the others exist.

## Layouts

| layout | Use it for | Small-size behaviour |
|---|---|---|
| `statement` | default, any essay or argument issue | best - the safest choice |
| `stat` | one number carries the issue (95%, 3x, 40 hours) | best - a number reads at any size |
| `frame` | the issue is about a tool, a screenshot, a diagram | good - type left, image right |
| `versus` | comparisons (Fable 5 vs GPT-5.6) | ok - the two names read, the notes do not |
| `ladder` | numbered structure (7 levels, 4 stages) | weakest - rows blur at 350px, use only when the list IS the story |

`surface: "dark"` (the one `#161616` band) is for announcements and deadlines only: cohort
close, webinar live, launch. Never for a normal issue.

## Copy rules (these are what make it read small)

- **Headline: 6 words or fewer.** 8 is the hard ceiling, 58 characters. Sentence case, ends
  with a full stop. It is the promise of the issue, not its title.
- **One blue phrase**, via `highlight`, two or three words, the load-bearing ones. Never two
  phrases, never half the headline in blue.
- **Deck is optional and one line**, 72 characters. It only exists for the big view.
- **No em dash** anywhere (brand rule). Comma, colon, or " - ".
- No emoji, no exclamation marks, no ALL CAPS outside mono labels and the wordmark.
- A number always carries its source in `stat.note` (max 48 chars).
- The eyebrow is the series or section: `THE BRIEFING`, `THOUGHT LOOP`, `HANDS ON`,
  `FIELD NOTES NO 42`, `COHORT 2`.

## Spec

```json
{
  "layout": "statement",
  "eyebrow": "THOUGHT LOOP",
  "headline": "The honest math behind AI agents.",
  "highlight": "honest math",
  "deck": "What the pilot budget never shows.",
  "surface": "light",
  "mark": "full",
  "qualifier": "By Andreas Horn",
  "slug": "honest-math",

  "stat":   {"value": "95%", "label": "OF PILOTS RETURN NOTHING", "note": "MIT NANDA, 2026"},
  "versus": {"left": {"kicker": "ANTHROPIC", "title": "Fable 5", "note": "Long agentic runs"},
             "mid": "vs",
             "right": {"kicker": "OPENAI", "title": "GPT-5.6", "note": "Raw speed"}},
  "rows":   [{"n": "01", "title": "Chat", "meta": "MOST PEOPLE STOP HERE"}],
  "image": "/abs/path/shot.png", "image_fit": "cover"
}
```

A top-level JSON array renders several thumbnails in one run. Everything except `layout` and
the layout's own payload is optional. Output lands next to the spec as
`hitl-thumb-{slug}-{YYYYMMDD}.png`, `-proof.png` and `-check.json`.

Default output directory when Andreas does not name one:
`~/OS/human-in-the-loop/hitl-brand-assets/thumbnails/`.

## What the checker enforces

Exit code is non-zero when any of these fail. Do not hand over a failing thumbnail.

| Check | Fix when it fails |
|---|---|
| content stays inside the 3:2 safe zone (x 128..1072) | the layout is too wide, shorten the copy |
| the copy fits at the minimum type size (magenta overflow flag) | cut words, never shrink type below 34px |
| headline <= 8 words, <= 58 chars, deck <= 72 chars | rewrite the hook, do not argue with it |
| **machine vision reads the headline on the 350px card** | the real test - shorter words, fewer of them |
| canvas is exactly 1200x630 | never resize the master |
| blue phrase is 3 words or fewer (warning) | highlight the load-bearing words only |
| 40%+ of the canvas empty (warning) | remove an element, not whitespace |

The OCR gate runs Apple Vision over an actual 350px downscale. If a machine cannot read the
headline there, a subscriber scrolling the archive cannot either.

## Design law (from BRAND-CANON.md, binding)

- White `#ffffff`, ink `#111111`, **one** accent `#0f62fe`. Dark band `#161616` with `#4589ff`.
  Never `#4589ff` or `#78a9ff` on white.
- IBM Plex Serif for display, Sans for body, Mono 500 for labels. Serif never below 24px.
- The lockup and `hitl.es` are fixed furniture, bottom row, every thumbnail.
- **Per-issue motif (default for essays since 2026-09-14, Andreas: "abstract, every time different, which fits").**
  Pass `motif` = an inline `<svg>` string, 240x240, placed right-aligned inside the safe zone. Draw it
  yourself for the issue's argument: geometric line art only, ink `#111111` strokes 3 to 6px plus ONE
  blue `#0f62fe` element (a fill or the load-bearing lines). Examples that worked: accelerating lines
  for "nobody is slowing down", nested shrinking frames for "the frontier gets smaller", a fence of
  bars with one gap for "entry barrier". Keep the drawing inside x 60..300 of its own viewBox so it
  never touches the headline's last word. No icons, no illustrations, no gradients, no second colour.
- The logomark is the inline SVG path, blue. `mark: "full"` draws it whole inside the safe zone
  (default since 2026-09-14, Andreas on the cropped one: "cut off"). `mark: true` is the old
  off-the-edge crop, do not use it for essay thumbnails. Never `loop.png`, never a gradient, never a second decorative element.
- Forbidden: gradients, shadows, robots, glowing brains, stock AI imagery, text on photos,
  centred body copy, more than one blue phrase, pill buttons.

## Delivery

1. Report the file path, the verdict and what the headline is.
2. Attach it to the beehiiv post when there is one: `save_image` with a
   `data:image/png;base64,...` URL, then set the returned asset id as the post's
   `thumbnail_id`. **Then verify** - fetch the returned CDN url and confirm it is 1200x630;
   beehiiv has silently truncated base64 uploads before. If it comes back wrong, tell
   Andreas to drop the PNG into the post's thumbnail slot by hand.
3. hitl.es/newsletter picks the thumbnail up from beehiiv automatically through
   `/api/issues`. Nothing to deploy.

## Samples

`samples/` holds one rendered example per layout with its proof sheet. Read them before
designing a new one, they are the calibration for what "good small" looks like here.
