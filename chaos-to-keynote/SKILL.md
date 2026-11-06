---
name: chaos-to-keynote
description: Turn a messy brain dump (usually a voice memo dictated in a taxi) into a CFO-grade Human in the Loop presentation. Title, agenda, one idea per slide, an "Ideas from the taxi" parking lot, speaker notes on every slide, every content slide tied to a goal in ~/Desktop/2026-goals.md, every claim carrying a number, a source or an experience qualifier. Navy, off-white and one orange accent. Trigger phrase is "chaos-to-keynote". Also fires on "turn this ramble into a deck", "brain dump to slides", "make this a keynote", "presentation from this voice memo". Not for the white-and-blue .pptx look (that is hitl-deck) and not for carousels or social cards (that is hitl-design).
---

# Chaos to Keynote

Andreas dictates his best thinking between customer calls, board prep and enterprise workshops, often in a taxi at 130 km/h. This skill takes that ramble and turns it into a deck he could stand behind in front of a CFO.

Do not judge the ramble. Never comment on how messy it was. Find the signal, structure it, hold the quality line.

## Trigger

He says **"chaos-to-keynote"** and pastes a dump (or points at a file or transcript). Run the whole process below without asking for a brief first. Ask only at the two points marked "ask once".

## Files in this skill

| Path | What |
|---|---|
| `reference/deck-template.html` | The deck design. Copy it, fill it, never restyle it. |
| `reference/example-ramble.md` and `reference/example-deck.html` | A real taxi memo and the finished deck built from it. Read both once before your first deck. |
| `reference/banned-words.txt` | Superlatives the lint rejects. |
| `scripts/lint-deck.mjs` | Mechanical check of every rule below. Exit 1 = not done. |
| `scripts/render-deck.mjs` | Slide PNGs (for your own review), 16:9 PDF, A4 notes handout. |

Both scripts run from anywhere: `node ~/.claude/skills/chaos-to-keynote/scripts/lint-deck.mjs <deck.html>`. Playwright is vendored in `scripts/node_modules`.

## Step 0: the goals (non-negotiable)

Read **`~/Desktop/2026-goals.md`** before touching the dump. The bullets under `## Goals` are the only valid goal tags; the tag is the bold word before the colon (`Cohort`, `Newsletter`, `Advisory`, `Product wedge`, `Book`).

- If the file is missing: **ask once**, "I can't find ~/Desktop/2026-goals.md. Paste the goals or point me at the file." Do not invent goals. The older `~/OS/projects/context/goals.md` is the June version and is only a fallback if he says so.
- Read it fresh every run. He edits it.

## Step 1: atomize

Read the whole dump first. Then break it into atomic ideas.

- **One idea per slide, always.** A dictated sentence with four ideas becomes four slides. Splitting is your job, not his.
- Deduplicate. Voice memos loop; merge repeats into the strongest single statement.
- Order the atoms into an arc that earns a decision: where we are, the problem in numbers, what to do, evidence, the ask.
- Map each atom to a goal. Maps to a goal and belongs in this room: content slide. Maps to no goal, or maps to a goal but is a note to himself (write a newsletter issue, buy a domain): **Ideas from the taxi**. Nothing is dropped silently.

## Step 2: claim discipline

This is what separates a deck he stands behind from one he mocks.

- Every claim carries one of three supports, in the `.evidence` line: a **number** with unit and basis, a **named source** (report, internal metric, the client's own figure), or the **experience qualifier** "based on my experience with about 50 enterprise rollouts" (use the count that is true for that claim).
- **No unsupported superlatives.** The lint checks `banned-words.txt`. He has publicly mocked decks that say "game-changer".
- Never manufacture precision. A dictated "over a million" stays "roughly 1.1 M €, client figure, to be confirmed by procurement". A claim with no support becomes an explicit `Working assumption:` with an evidence line saying what will replace it, or it goes to the taxi.
- If a number matters and the dump does not contain it, **ask once** for it at the end, with the slide filled and `[number?]` in place. The lint refuses to pass a deck with placeholders, so the deck is not done until he answers or the claim moves to the taxi.
- Instructions to himself ("check with procurement before Thursday") go in the notes, never on the slide.

## Step 3: structure, every single time

1. **Title** (navy): the thesis as one sentence the room can disagree with, not a topic. Presenter line: `Andreas Horn, Founder, Human in the Loop`, then occasion and date.
2. **Agenda**: 3 to 6 numbered stops naming sections, not slides.
3. **Content slides**, one idea each, types `idea`, `number` (when one figure carries the idea), and at most one `ask` (a CFO deck earns one decision). Each carries `data-goal`.
4. **Ideas from the taxi**, last slide, always present even if it holds one line.

Between 7 and 14 slides is normal. If the arc needs more, the dump probably holds two decks; say so and build the one he asked for.

## Step 4: speaker notes on every slide

Elevator briefing, 30 seconds, four rows, exact labels the lint checks:

- **Say**: what to say out loud, in his voice, under 75 words.
- **Don't say**: the trap on this slide. The overclaim, the tangent, the number not to promise.
- **CFO asks**: the one question the CFO will most likely ask here. Phrased as a question.
- **Answer**: one defensible line.

## Step 5: tone

Confident, precise, slightly dry. Short declarative sentences. No hype, no filler.

- **One understated joke per deck, maximum**, and only if it earns its place. Mark that slide `data-joke` so the lint can count. Never on the ask, never on the numbers. Zero beats forced.
- No em dashes or en dashes anywhere, slide or notes. The lint rejects them.
- Serious person, one accent colour. The writing matches: disciplined, not decorated.

## Step 6: build

Copy `reference/deck-template.html` to the output folder as `deck.html` and fill it. The design is fixed and does not drift between decks:

- **Three colours.** Navy `#0A1F33` for ink and the title slide, off-white `#FAF6EF` paper, orange `#E8622C` for the horizon tick and at most **one** `class="accent"` element per slide. The accent belongs on the figure of a number slide, or nowhere. Never on a word inside a sentence.
- **IBM Plex Sans** for everything, Plex Mono for evidence lines and the footer. No web fonts, no CDN, no images, no gradients, no icons. If you feel the urge to add a lightbulb, take a walk instead.
- The slide types, the horizon line, the footer with the goal tag and the page counter are all in the template. Do not hand-write chrome; the script injects it. Do not add CSS.
- For a compound word in a headline use `&#8209;` (non-breaking hyphen) so "eight-week" does not split across lines.
- Keep the `<title>` as the deck thesis in three to five words, and set `data-date` on `<body>`.

Output folder: `~/OS/human-in-the-loop/keynotes/<yyyy-mm-dd>-<slug>/` (HITL work lives under `human-in-the-loop/`). Put `ramble.md` (the raw dump, verbatim) next to `deck.html` so future Andreas can see what past Andreas said.

## Step 7: verify, then look

```
node ~/.claude/skills/chaos-to-keynote/scripts/lint-deck.mjs deck.html
node ~/.claude/skills/chaos-to-keynote/scripts/render-deck.mjs deck.html --all
```

Lint must print `PASS`. Then open at least the title, one idea slide, the number slide, the ask and the taxi PNG in `slides/` and look at them: line breaks in headlines, orphans, an evidence line that wraps to three lines, a claim that is really two. Fix and re-run. A deck that has not been looked at is not done.

Render produces `deck.pdf` (send-around, one slide per page) and `deck-notes.pdf` (A4, slide plus notes, what he reads in the taxi).

## Step 8: hand over

Reply with: the thesis, the slide list as one line per slide with its goal tag, the taxi items, any `[number?]` still open, the joke if there is one, and the three paths. Offer to publish `deck.html` as an Artifact so it opens on his phone. **Never publish a deck with real client numbers without an explicit go.**

Presenting: open `deck.html` in a browser, arrow keys or click halves, `S` shows notes under the slide, `P` opens a presenter window with notes, timer and next slide (stays in sync across windows), `F` fullscreen, swipe on phone.

## Definition of done

- [ ] `~/Desktop/2026-goals.md` read; every content slide has a `data-goal` that matches a bullet there.
- [ ] Title, agenda, one idea per slide, at most one ask, Ideas from the taxi last.
- [ ] Every claim has an evidence line. No superlatives. No `[number?]` left unless he has been asked.
- [ ] Notes on every slide: Say / Don't say / CFO asks / Answer.
- [ ] Three colours, one accent per slide at most, no chrome hand-written, no em dashes.
- [ ] At most one joke, marked `data-joke`.
- [ ] Lint prints PASS; PNGs looked at; PDF and notes handout rendered.
- [ ] `ramble.md` saved next to the deck.
