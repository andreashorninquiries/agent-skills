# The "make it perfect" review pass

When Andreas says "make it perfect" (or you want an airtight final pass), don't eyeball it
alone — run a multi-agent review, verify the findings adversarially, and apply only the real
ones. This is how the reference deck caught a factual error on a reproduced chart, a leaked
editorial to-do in a footer, and a misquote — none of which a single read had surfaced.

## Shape
1. **Fan out reviewers in parallel**, each over a different dimension, each returning
   structured findings `{slide, severity, issue, fix}`. Give each the paths to: the generator
   script (source of truth for text + notes), the rendered PNGs (`render/slide-NN.png`), the
   fact sheet / sources, and the audience brief.
2. **Verify each finding adversarially** — a skeptic per finding that defaults to "not real"
   unless it clearly improves correctness, clarity, narrative, visual integrity, or brand
   fidelity, and that returns the exact minimal edit to apply.
3. **Apply the verified fixes**, re-render, re-verify. Fix in the generator, never by hand-
   editing packed XML.

## The reviewer set (adapt as needed)
- **content-claims-slop** — claim discipline, banned words, one-idea-per-slide, headline
  sharpness, spoken-delivery quality.
- **fact-accuracy** — every number, date, name, quote, attribution vs. the sources; internal
  consistency; imprecise/wrong source captions; leaked to-dos.
- **narrative-arc** — the spine as a spoken talk; weak transitions; redundancy; framework
  fatigue; where the payoff lands; is the penultimate idea the right one.
- **visual (split across the deck, ~7 slides each)** — overflow/clipping at edges, overlap,
  uneven gaps, misalignment, low contrast, orphan words, chart legibility, bottom-line
  collisions. Reviewers must actually VIEW the PNGs.
- **brand-canon** — palette, blue-period, mono-muted labels, hairlines-not-bars, serif ≥24px,
  and zero em/en dashes anywhere (visible text and notes).
- **speaker-notes** — Say/Don't say/Question/Answer present and tight; off-voice or hypey
  phrasing; a "Say" that just re-reads the slide; false neighbour-talk callbacks; realistic timing.
- **audience-fit** — over-explaining basics to an expert room; anything reading as a product
  pitch; missed chances to reference/differentiate from neighbouring talks; register mismatches;
  local/sovereignty framings the specific room cares about.
- **completeness-critic** — what would take it from very good to unforgettable: a missing beat,
  a number that lands harder, an underpowered visual, a callback not paid off, the one line the
  room remembers.

## If the Workflow tool is available
Encode exactly this as a two-phase workflow: `parallel(reviewers → findings)`, dedup across all
findings, `parallel(each finding → adversarial verdict)`, keep `verdict.real`, sort by severity,
return the fix list. Then apply. (This is what produced the 67-fix pass on the reference deck.)
Reviewers should use `agentType: 'general-purpose'` so they can read files and view images.

## If not (no subagents)
Do the same dimensions yourself, one at a time, viewing the PNGs, and keep a running fix list —
then apply, re-render, re-verify. Slower, but the same discipline.

## Judgment when applying
- Fix real defects; skip subjective churn. When two reviewers propose different wordings for
  the same fix, pick the one that's most accurate and most on-brand, not the longest.
- Don't let a review balloon the deck. If reviewers say "cut a framework slide" but Andreas
  wants it kept, keep it and sharpen its intro instead.
- After applying, re-run the em/en-dash grep, the placeholder grep, and the notes-present check.
