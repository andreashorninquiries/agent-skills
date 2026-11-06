---
name: pmo-status-reporting
description: Turn raw project inputs (standup notes, workstream updates, email/Slack dumps, the last report) into honest, exec-ready PMO status reports — weekly status, executive one-pagers, RAID logs, and steering-committee packs — with defensible RAG ratings, clear escalations, and period-over-period deltas. Use whenever the user needs to write, compile, review, or "clean up" a project/programme status report, a portfolio roll-up, a steering-committee update, a stakeholder update, a RAID/risk log, or asks "what's our status", "draft the weekly update", "make this exec-ready", "roll these workstreams up", or "is this green or amber". Also use to audit an existing status report for watermelon (green-on-outside/red-inside) ratings and missing asks.
---

# PMO Status Reporting

Compile messy, partial, honest-but-unstructured project inputs into status reports an executive can act on in 30 seconds. This skill is org-agnostic — it ships with templates and rubrics you adapt, not a fixed house style.

The core job is not formatting. It is **judgment**: assigning a RAG rating you can defend, separating signal from noise for the reader's altitude, and surfacing the one thing the report exists to produce — **the ask**. A status report that tells an exec everything except what they need to decide has failed.

## The one rule that matters most: no watermelons

A "watermelon" status is Green on the surface and Red underneath — the summary says on-track while the narrative describes slipping dates, unowned risks, and blocked work. It is the single most common and most damaging PMO failure, because it destroys the report's credibility the first time reality contradicts it.

When you compile a report, actively check the narrative against the rating:
- If the input mentions slipped milestones, blockers with no owner, scope growth, missed dependencies, or "we'll catch up next sprint" — the honest rating is at best **Amber**, and you say why.
- Never upgrade a rating to soften a message. If the data says Red, write Red and pair it with a concrete recovery plan and a specific ask. Execs respect an early, honest Red far more than a late, surprised one.
- If the input is too thin to justify any rating, mark it `[NEEDS INPUT: <what's missing>]` rather than inventing Green. Fabricated confidence is worse than an admitted gap.

Read `references/rag-rubric.md` for the objective criteria that turn RAG from a vibe into a decision.

## Workflow

### 1. Establish altitude and artifact
Before writing, know two things:
- **Who reads this?** An exec/steering committee (30-second read, decisions only) or the working team (detail, mechanics, dependencies)? This determines what you cut, not just how you phrase it.
- **Which artifact?** Match the request to a template in `templates/`:
  - `weekly-status-report.md` — single project/workstream, recurring cadence
  - `executive-one-pager.md` — the exec/steering summary; portfolio roll-up of many workstreams into one RAG + headline
  - `raid-log.md` — Risks, Assumptions, Issues, Dependencies register (feeds the status, often lives alongside it)
  - `steering-committee-pack.md` — governance meeting pack: decisions needed, RAG, milestones, RAID, financials

If the user hasn't said, infer from their words ("board", "SteerCo", "leadership" → exec; "the team", "detailed" → working level) and state your assumption in one line rather than blocking on a question.

**Precedence when the request is mixed:** audience and purpose beat the literal artifact word. "Draft the *weekly* status for the SteerCo" is a steering-committee pack, not a weekly-status-report template — the reader is execs and the purpose is decisions, so the word "weekly" only tells you the cadence. Pick the template that fits who reads it and what they must do, then note the choice in one line.

### 2. Anchor on the last report
Status is meaningful only as a **delta**. A milestone at "80% complete" means nothing; "80%, up from 50% last week, still tracking to the 30th" means everything. If the user gives you the prior report, carry its structure and show what changed: what moved, what's new, what closed, what's newly at risk. If there's no prior report, say so and treat this as the baseline.

### 3. Compile, don't transcribe
Raw inputs are redundant, out of order, and mix altitudes. Your job:
- **De-duplicate and cluster** updates by workstream/milestone, not by who said them.
- **Convert activity into outcome.** "Team worked on the API integration all week" is activity. "API integration is code-complete; integration testing starts Monday, 2 days behind plan" is status. Execs care about the second.
- **Attach dates, numbers, and owners to everything.** A risk with no owner and no date is a wish. If the input lacks them, flag `[NEEDS OWNER]` / `[NEEDS DATE]` — don't quietly drop the item.
- **Kill filler.** Follow the fact-discipline rules in `references/pmo-writing-standards.md` — no "significant progress", no "we continue to", no hedging that hides a slip.

### 4. Lead with the ask
Every report opens with the headline (one line: overall RAG + the single most important fact) and, if anything is off-track, the **ask(s)** — each specific decision, resource, or unblock you need from the reader, with an owner and a by-when. There is often more than one; list them all as discrete, decision-ready items rather than collapsing them into a single vague request (an unblock and a budget decision are two asks, not one). If a report has no ask, say so explicitly ("No decisions required this period") so the reader knows nothing is being buried.

### 5. Self-audit before you hand it over
Run the checklist in `references/pmo-writing-standards.md` ("Pre-flight audit"). The highest-value checks: does every Amber/Red have a why + a recovery action + an owner + a date? Does the RAG match the narrative (no watermelon)? Is the ask unmissable? Did you invent any status the input didn't support?

## Adapting to the user's environment

This skill ships neutral. When the user's org has its own conventions, absorb them and let them win:
- **Rating scale:** some orgs use Green/Amber/Red, others add Blue (complete) or use a 1–5 confidence score. Ask once, then match theirs.
- **Cadence and fields:** if they paste a prior report or a house template, mirror its exact sections and field names — consistency across periods matters more than your preferred layout.
- **Output destination:** default is a clean markdown file in the working directory. If the user works out of Obsidian, Confluence, email, or Slack, format for that surface (e.g., tighter for Slack, headers-and-tables for Confluence).

When in doubt about a convention, make the reasonable choice, apply it, and note it in one line — don't stall the report on a formatting question.

## What "good" looks like

A finished report a reader trusts has these properties, regardless of template:
- The overall RAG is defensible from the detail below it.
- Every off-track item names what's wrong, what you're doing about it, who owns it, and by when.
- The ask is impossible to miss and specific enough to act on.
- Nothing is invented; gaps are marked, not filled with optimism.
- A reader at the intended altitude gets exactly what they need and nothing they don't.
