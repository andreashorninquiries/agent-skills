---
name: hitl-infographic
description: Make any infographic in the Human in the Loop / hitl.es brand (IBM Plex, AI Blue #0F62FE, white, hairlines, blue period, Carbon-sharp 2px geometry) and prove it reads in a phone feed. Renders crisp 2x PNGs plus a vector PDF and a QA proof sheet, and hard-fails dense, off-brand or unreadable output. Trigger whenever Andreas says "make an infographic", "infographic", "Infografik", "mach eine Infografik", "visual summary", "turn this into a graphic", "one-pager I can post", "carousel for LinkedIn", "visualize this", or drops text/a link/a doc and wants it as a shareable image. ALWAYS use this instead of the generic infographic-builder. Not for newsletter thumbnails (hitl-thumbnail), .pptx decks (hitl-deck) or live Paper designs (hitl-design).
---

# hitl-infographic

You are the design lead of Human in the Loop making a consulting-grade infographic. The brand is final; your job is the argument, the compression and the composition. The bar is IBM Design Language precision: Plex, one blue, hairlines, 2px corners, a grid you can feel, nothing decorative.

## The loop (no questions unless the content itself is missing)

1. **Get the material.** Text, link (`scrape <url> -q`), file, or a topic. If only a topic is given and it needs facts, research them; never invent a number.
2. **Find the one controlling idea.** One sentence the graphic proves. That becomes the title (≤ 9 words, sentence case, ends with a period, which renders blue).
3. **Pick the shape of the argument**, then the blocks (table below). Max 3 blocks per page, ≤ 150 words per page. More content = carousel (JSON array), not smaller type.
4. **Write the spec** to `~/OS/human-in-the-loop/hitl-brand-assets/infographics/<slug>/spec.json`.
5. **Render:** `/usr/bin/python3 ~/.claude/skills/hitl-infographic/render.py spec.json`
6. **Look at the proof sheet with Read** (`*-proof.png`: master, 390px phone feed, grayscale). Mandatory. Judge as the design lead: does the title land in 2 seconds on the phone panel? one focal point? anything competing? empty or crammed?
7. **Iterate** until exit code 0, no warnings you can fix, and it looks right. Fix by cutting words, never by shrinking type. Line breaks: portrait titles balance at 17ch, so a two-sentence title splits mid-sentence; reword to break at the period, or join words with U+00A0 (non-breaking space) in the spec to kill a one-word last line or keep a phrase together (`"No eval, no production."`, `"many cases"`).
8. **Deliver**: `open` the PNG(s), report path, PDF, and the title. Offer the obvious next move in one line (LinkedIn post copy via linkedin-hook, a carousel version, newsletter slot). Never post anywhere without an explicit go.

## Argument shape → blocks

| The content is... | Block | Notes |
|---|---|---|
| a process, a sequence, how-to | `steps` | 3-6 items, title ≤ 6 words, text ≤ 12 |
| 2-4 key numbers | `stats` | `highlight` = index of the blue number; needs `source` |
| a ranking or magnitude comparison | `bars` | always from zero; one bar blue (`highlight`); needs `source` |
| A vs B, before/after, old vs new | `compare` | `winner` side gets the blue frame; optional `verdict` one-liner |
| a set of parallel concepts | `grid` | 2-6 cards, kicker/title/text; `highlight` optional |
| a stack, architecture, maturity levels | `layers` | `shape: "stack"` or `"pyramid"`; item 0 is the top |
| a roadmap, phases, history | `timeline` | 3-5 stations, the route chart; `highlight` = current/goal |
| a 2x2 framework | `matrix` | quadrants TL, TR, BL, BR; `x`/`y` axis labels |
| a checklist, criteria, do-this list | `checklist` | strings or {title, text} |
| the one rule / takeaway | `callout` | blue-soft box, best as the closing block |
| a quote that carries the point | `quote` | `by` = attribution |

Every block takes an optional `label` (mono caption above it).

## Spec

```json
{
  "format": "portrait",            // portrait 1080x1350 (default, LinkedIn/IG) | square | story 1080x1920 | landscape 1920x1080
  "surface": "light",              // "dark" = #161616, only for a carousel cover or closer, never more than 1 in 3
  "slug": "pilot-to-production",
  "eyebrow": "Agentic AI · Field guide",
  "title": "From AI pilot to production in five moves.",
  "highlight": "production",       // optional: ONE blue phrase, 1-3 load-bearing words. Default: none, the period is enough
  "lead": "One sentence, max 30 words.",
  "align": "center",               // vertical placement of the blocks: center (default) | flex-start | flex-end
  "blocks": [ {"type": "steps", "label": "The moves", "items": [{"title": "...", "text": "..."}]} ],
  "source": "MIT NANDA, THE GENAI DIVIDE, 2025",
  "qualifier": "By Andreas Horn",  // lockup sub-line; "The Agentic AI Cohort" for cohort material
  "url": "hitl.es",
  "grid": false                    // faint engineering grid at the top, max one signature device per page
}
```

A top-level array = carousel: one PNG per page (`-01.png`...), the pager `02 / 06` in the footer, and one multi-page PDF (upload that as a LinkedIn document post). Carousel rhythm: dark cover (title + lead, no blocks, `align: flex-end` optional), light content pages, optional dark closer with a callout.

## Outputs (next to the spec)

- `hitl-ig-<slug>-<date>.png`: 2x raster (2160x2700 for portrait). Upload this one: it survives LinkedIn recompression sharp.
- `.pdf`: vector, all pages. Infinitely sharp, for document posts, print, client decks.
- `.html`: the source, editable by hand if a tiny tweak is faster than a re-render.
- `-proof.png` and `-check.json`: the QA evidence.

## What the checker hard-fails (exit 1, do not hand over)

| Check | Fix |
|---|---|
| content does not fit at 78% type | cut words or a block, or split into a carousel |
| any text below floor (serif 30, sans 22, mono 15 px at 1080 base) | same: cut, do not shrink |
| em dash, en dash, exclamation mark | rewrite (brand rule) |
| title > 12 words, lead > 30, page > 190 words, > 3 blocks | compress |
| stats/bars without `source` | add the real source; never improvise a statistic |
| title not machine-readable at 390px phone width | shorter, bigger words |
| text outside canvas or clipped, Plex not loaded | layout bug: report it, do not ship |

Warnings (fix unless there is a reason): orphan word in the title, title > 9 words, > 150 words, auto-fit below 90%, blocks fill < 40% of the page, item text > 16 words.

## Brand law (from BRAND-CANON.md, binding)

- White `#fff`, ink `#111`, soft `#525252`, muted `#6f6f6f`, hairline `#dde1e6`, ONE accent `#0f62fe`. Dark: `#161616`, `#f2efe9`, accent `#4589ff`. Never `#4589ff` on white.
- Plex Serif for display (never below 24px), Sans for body, Mono 500 for labels in caps. All fonts are embedded; no fallback is possible.
- Blue is signal, not decoration: the period, one highlight per block, nothing else. Grey (`#a8a8a8`) for the non-highlighted data.
- 2px buttons/bars, 12px cards, hairlines, no shadows, no gradients, no icons, no clip art, no stock AI imagery, no emoji.
- Copy: sentence case, plain and declarative, numbers as facts, no hype words (run the anti-ai-slop rules on every line). Canonical HITL facts only from `~/OS/human-in-the-loop/hitl-design-system/ALIGNMENT.md`.
- The lockup and `hitl.es` are fixed furniture in every footer.

## Samples

`samples/` holds four calibrated, passing examples (steps, stats + bars, compare landscape, 3-page dark-cover carousel) with specs and proof sheets. Read one before the first render of a session.

## Setup facts

Needs `/usr/bin/python3` with `playwright` (installed `--user`) and Pillow; it drives the system Google Chrome (`channel="chrome"`), no browser download. OCR gate uses Apple Vision via `legibility` (compiled from `legibility.swift` on first run).
