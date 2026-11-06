---
name: anti-ai-slop
description: Enforce Andreas Horn's no-AI-slop writing standard on any prose, document, post, or response. Use whenever the user is producing or reviewing written content (book chapters, LinkedIn posts, articles, emails, reports). Triggers include "review for ai slop", "anti slop check", "make it sound human", "tighten the prose", "no slop", or any time the user asks to revise written content for quality.
---

# Anti AI-Slop Writing Standard

This skill enforces a strict quality standard against the typical patterns of AI-generated writing ("AI slop"). When invoked, it audits prose against the rules below and produces a revised version plus a one-page slop report.

## When to invoke

- Reviewing book chapters, articles, blog posts, LinkedIn posts, emails, internal docs.
- Final pass before publishing — the "slop check."
- When user says: "review for slop", "make it sound human", "no AI flavor", "tighten it", "Packt-quality check", "make it not read like ChatGPT".

## The Slop Patterns to Eliminate

### 1. Filler openers and closers
**KILL:**
- "Let's dive into..." / "Let me walk you through..." / "Let me explain..."
- "In today's fast-paced world..."
- "It's important to note that..."
- "In conclusion..." / "To summarize..." / "In summary..."
- "I hope this helps!" / "Feel free to ask!" / "Happy to clarify!"
- "Great question!" / "Excellent point!"

### 2. Hedge phrases and weasel words
**KILL:**
- "delve into", "leverage", "unlock", "harness the power of"
- "robust", "seamless", "streamline", "synergy"
- "in the realm of", "in the world of", "the landscape of"
- "navigate the complexities of"
- "at its core", "fundamentally", "essentially" (when load-bearing)
- "It's worth noting", "It's important to remember"

### 3. AI cadence patterns
**KILL:**
- Three-item rule of three for everything ("simple, fast, and reliable")
- Symmetrical sentence pairs ("Not just X — but Y")
- Em-dash sandwiches with hedge ("This is — in many ways — the future")
- Constant pivots: "However", "That said", "On the other hand" stacked
- Smarmy mid-sentence asides in parens
- "Think of it like..." every metaphor

### 4. Fake authority and false specificity
**KILL:**
- Made-up statistics with no source ("studies show that 73% of...")
- Generic CEO platitudes
- Listicles where the items are restatements of each other
- Faux research-paper voice ("This phenomenon is known as...") for trivial claims

### 5. Bullet-point poisoning
**KILL:**
- Bullets where the points repeat the section header
- Bullets that are full paragraphs
- Bullets that should be sentences
- Bullets stacked 7+ deep
- Headers every 80 words

### 6. Adjective spray
**KILL:**
- "powerful", "comprehensive", "advanced", "innovative", "revolutionary",
  "game-changing", "cutting-edge", "world-class", "best-in-class"
- Stacking adjectives ("a powerful, robust, comprehensive solution")

### 7. Hedge-and-pivot endings
**KILL:**
- "While [X], it's important to also remember [Y]"
- "Ultimately, the answer depends on..."
- "There's no one-size-fits-all..."

## What good prose looks like (Andreas's voice)

- **Lead with the answer.** No preamble.
- **Concrete over abstract.** Names, numbers, scenes, not concepts about concepts.
- **Verbs > nouns.** Prefer "ship" over "shipment of"; "decide" over "decision-making process".
- **One claim per sentence.** Cut compound-sentence pile-ups.
- **Voice is allowed.** Personal, occasionally blunt, dry. Not corporate-neutral.
- **Cut 30%.** Anything you can remove without losing meaning, remove.
- **German colloquialisms welcome** in personal writing; English clean and tight in pro contexts.

## Workflow

When invoked on a piece of writing:

### Step 1 — Audit (no edits yet)
Produce a slop report:
```
SLOP REPORT for [title]
─────────────────────────
Filler openers/closers:    [count] — [examples]
Hedge/weasel words:         [count] — [list]
AI cadence patterns:        [count] — [examples]
Adjective spray:            [count] — [worst offenders]
Bullets where prose belongs: [Y/N + where]
Length vs. value:           original [N] words — target [N-30%] words
Voice consistency:          [pass/fail + diagnosis]
─────────────────────────
Verdict: [SHIP / NEEDS REVISION / SLOP]
```

### Step 2 — Surgical revision
Rewrite the piece following the rules. Show the **diff** if practical (highlights removed text); otherwise produce the clean version.

### Step 3 — Self-check
Before presenting the revision, run it through the audit again. If any section still has 2+ slop patterns, do another pass. Don't ship until the report says SHIP.

## What NOT to do

- Don't replace one cliché with another (don't swap "leverage" for "utilize" — both are slop).
- Don't add new filler in the rewrite ("So, what does this mean?").
- Don't pad to hit a length target. Always cut, never add.
- Don't soften strong claims. If the original says "this is wrong", don't rewrite to "this can sometimes be problematic".

## Reference: Packt-quality book voice

When the context is book chapters (e.g., *Mastering Claude Code*), apply the standard above plus:
- Technical accuracy is non-negotiable. Verify command syntax, file paths, version numbers.
- Code blocks must compile/run as written.
- Examples must be realistic, not toy.
- A single chapter reads like one author wrote it sober. No tone whiplash between sections.
- Each chapter ends when the chapter ends. No "in the next chapter we will explore..." filler.

## Final test

If a sentence could appear unchanged in any random AI tool's marketing blog, kill it.
