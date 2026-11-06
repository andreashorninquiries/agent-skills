---
name: spark-idea
description: Run a business idea through the SPARK method (Scout, Planer, Ausführer, Reviewer, Koordinator) — from raw idea to a researched, red-teamed Idea Dossier pushed to the user's Notion idea board. Use whenever the user drops a business, product, or side-project idea and wants it researched, validated, structured, scored, or saved to Notion. Triggers include "spark this", "/spark-idea", "validate this idea", "is this a good business idea", "research this idea for me", "run the pipeline on this idea", "add this idea to my board" — and also when the user simply describes a new business idea and asks what you think of its potential.
---

# SPARK Idea — Business Idea Pipeline

Take one business idea from raw thought to a decision-ready **Idea Dossier**, then file it on the user's Notion idea board. Five roles run as one pipeline, each consuming the previous role's output. The user is technical and wants autonomy: run the whole pipeline without checkpoints, then present the finished dossier and the Notion link.

Work through the roles in order. Keep each role's output tight — the dossier is a decision document, not a report. Everything in English.

## Input

Capture from the user's message (ask ONLY if the idea itself is missing — never block on optional fields):
- **Idea** — what it is, one paragraph
- **Context** (optional) — target user, why now, what the user already knows or has tried

## Phase 1 — Scout (research)

Goal: understand the problem space before judging the idea. Spawn parallel research agents (general-purpose, with WebSearch) — one per angle, in a single message:

1. **Market** — size, growth, who pays for solutions in this space today
2. **Competition** — existing players, their pricing, gaps and complaints (look for real user complaints: Reddit, HN, G2, reviews)
3. **Trends & timing** — why now / why not now; tech, regulatory, or behavioral shifts
4. **Monetization** — how comparable products make money, typical price points, CAC/channel reality

Each agent returns compact findings with sources. If web access fails, note it and proceed with reasoning-only research — flag the dossier as "desk research unavailable".

## Phase 2 — Planer (structure)

From Scout's findings, define — decisively, no hedging:
- **Target customer** — one specific segment, not "everyone who..."
- **Value proposition** — one sentence: for WHOM, what PAIN, why BETTER than status quo
- **Wedge / MVP** — the smallest sellable version and the first channel to reach customers
- **Validation plan** — the 2-3 cheapest experiments that would prove or kill the core assumption, with a concrete success threshold each (e.g. "10 cold outreaches → 3 discovery calls booked")

## Phase 3 — Ausführer (produce the dossier)

Assemble the Idea Dossier in exactly this structure:

If the user didn't name the idea, coin a short descriptive working name — it becomes the Notion page title and the fallback filename.

```markdown
# [Idea Name]
**One-liner:** ...
**Verdict:** PURSUE | PARK | KILL — [one sentence why]  <!-- filled by Koordinator -->
**Score:** X/50  <!-- filled by Reviewer -->

## Problem & Customer
## Solution & Wedge
## Market & Timing
## Competition
## Business Model
## Validation Plan
## Risks & Kill Criteria    <!-- Reviewer adds the 3 weakest assumptions + most likely death here -->
## Reviewer Scorecard       <!-- filled by Reviewer: 5 dimensions, score + one-line justification each -->
## Koordinator Decision     <!-- verdict rationale + next actions -->
## Sources
```

Every claim carries a number, a source, or an explicit "assumption:" label. No filler sections — if Scout found nothing for a section, say so in one line.

## Phase 4 — Reviewer (red-team)

Now switch stance: attack the dossier. Do not soften Scout/Planer conclusions to be consistent — inconsistency between phases is signal, keep it visible.
- Name the 3 weakest assumptions and the most likely way this idea dies
- Check for founder-reality fit: can a solo builder with AI tooling actually ship the wedge?
- Score 5 dimensions, 1-10 each (total /50): **Problem severity · Market attractiveness · Feasibility (solo+AI) · Differentiation/moat · Distribution access**
- One sentence of justification per score. Be stingy: 7+ means genuinely strong evidence.

## Phase 5 — Koordinator (decide & file)

1. Set the **Verdict**: PURSUE (score ≥35 and no fatal risk), PARK (interesting but wrong timing/fit — say what would change the call), KILL (fatal flaw — name it). Override the score if one dimension is fatal; say so.
2. List the 3 next actions if PURSUE (taken from the validation plan).
3. File to Notion (below), then present the user: verdict + score + 3-bullet summary + Notion link. Full dossier only on request — they can read it in Notion.

## Notion filing

Uses the **Notion MCP** (server name `notion`; load tools via ToolSearch, e.g. `select:mcp__notion__notion-search,mcp__notion__notion-create-pages` — fetch/update variants exist too).

0. **Verify availability first:** if ToolSearch finds no `mcp__notion__*` tools, treat the MCP as missing/unauthenticated (the two are indistinguishable from here) and go straight to **Fallbacks** — skip steps 1-3.
1. **Find the board:** Read `board.json` next to this SKILL.md. If present, use its `data_source_id`/`database_id`. If missing: search Notion for the user's idea board (queries like "ideas", "business ideas", "idea board"), pick the best database match — if genuinely ambiguous, ask the user once — then write `board.json` (`{"database_id": "...", "data_source_id": "...", "name": "..."}`) so future runs skip discovery.
2. **Map properties:** fetch the database schema and map only properties that exist — typical: title = idea name, status/select = "New" or nearest inbox-like option, date = today, score/number if present. Never invent new properties.
3. **Create the page** in the database with the full dossier as page content (Notion-flavored markdown).
4. **Fallbacks:** If the Notion MCP is missing or unauthenticated, tell the user to run `/mcp` → notion to authenticate, and save the dossier to `~/Documents/Obsidian Vault/00 Inbox/[Idea Name] – SPARK Dossier.md` instead so nothing is lost. If page creation fails, same fallback, and report the error briefly.

## Iterating

If the user pushes back on any part ("rerun Scout on competition", "rescore feasibility", "PURSUE anyway"), rerun only that role and update the existing Notion page (fetch → update) rather than creating a duplicate.
