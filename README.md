# Agent Skills

The skills I use day to day with Claude Code and claude.ai: 16 workflow skills built for The Agentic AI Cohort, plus 40 craft skills for writing, LinkedIn, decks and visuals, research, and working with Claude itself.

A skill is a small instruction file you drop into Claude Code. It teaches your agent one good habit. You install the ones you want and leave the rest.

Andreas Horn, [Human in the Loop](https://hitl.es)

---

## Install a skill

Each skill is a folder with a `SKILL.md` inside.

**Claude Code:**

1. Download the skill's folder from this repo (or `git clone https://github.com/andreashorninquiries/agent-skills.git`).
2. Drop it into your `.claude/skills/` folder.
3. Start a new Claude Code session. The skill triggers on its own, or call it by name (`/grill-me`).

**claude.ai / Claude desktop:** zip one skill folder (the folder itself at the zip root), then Settings > Customize > Skills > Upload skill.

```bash
cd agent-skills && zip -r grill-me.zip grill-me
```

New here? Start with `/visual-plan` and `/quick-recap`. They pay off on day one. Add more once you see how they change your sessions.

---

## Cohort workflow skills

### Plan and review the work

| Skill | What it does | Use when |
|---|---|---|
| `/visual-plan` | Turns a text plan into a visual one: diagrams, file maps, annotated code, open questions. | You want to approve the approach before the agent touches a file. |
| `/visual-recap` | Turns a branch, commit, or PR into a visual recap: annotated diffs, diagrams, review notes. | You need to review finished work without drowning in raw code. |
| `/plan-arbiter` | Compares competing plans and returns a decision memo: the winner, the rejects, the checks to run. | You have more than one strategy on the table. |
| `/agent-watchdog` | Audits another agent's work from a transcript, PR, or branch; reports gaps and can fix them. | One agent hands off to another and you want a second set of eyes. |

### Keep the agent disciplined

| Skill | What it does | Use when |
|---|---|---|
| `/plow-ahead` | Converts routine questions into sensible assumptions, then recaps every decision it made. | You want autonomy: get it done, then tell me what you decided. |
| `/quick-recap` | Adds a one-line status to every response: green (done), yellow (do one thing), red (blocked). | You want every reply to end with a clear signal. |
| `/read-the-damn-docs` | Forces a web search of the real, current docs before acting on installs, APIs, limits, deploys. | Anything touches an external tool that changes often. |
| `/stay-within-limits` | Checks usage before big work and pauses near the limit, leaving a clean plan to resume. | You run long or parallel sessions and don't want to hit a wall mid-task. |

### Spend the expensive model wisely

| Skill | What it does | Use when |
|---|---|---|
| `/efficient-fable` | Keeps the top model as orchestrator and final judge; lighter agents do the token-heavy lifting. | You're on a premium model and want its attention on decisions. |
| `/efficient-frontier` | The same orchestration pattern applied to any high-cost frontier model. | The work can be split and you don't want your priciest model doing every scan. |

### Six worth building first

Different from the ready-made set above: these are foundational workflows you build into your own setup for real project work. Each solves a predictable weak point.

| Skill | What it does | Build when |
|---|---|---|
| `skill-creator` | Packages a process you keep repeating into a reusable skill. | You write the same long instructions a third or fourth time. |
| `planning` | Makes Claude inspect the code and propose a plan before editing. | A change has uncertainty, multiple files, or core logic (auth, billing, migrations). |
| `context-management` | Compresses noisy tool output into focused summaries during long sessions. | Sessions run long with repeated tests, debugging, or browser automation. |
| `memory` | Carries project knowledge across sessions; verified against the current code. | Work spans days or weeks, or you switch between several repos. |
| `code-review` | Reviews generated code as a draft: requirement match, edge cases, tests, fit. | Anything important heads for merge, especially auth, payments, migrations. |
| `frontend-design` | Guides hierarchy, states, responsiveness, and the design system before final UI. | The output is visual: dashboards, landing pages, admin panels, docs. |

---

## Craft skills

### Writing and voice

| Skill | What it does |
|---|---|
| [`anti-ai-slop`](anti-ai-slop/SKILL.md) | Enforce my no-AI-slop writing standard on any prose, document, post, or response. |
| [`kill-the-slop`](kill-the-slop/SKILL.md) | Edit drafts into sharper, more human writing while preserving the writer's voice, or detect AI-slop patterns without rewriting. |
| [`delete-ai-words`](delete-ai-words/SKILL.md) | Audit and rewrite any text so it stops sounding like AI. |
| [`rh-humanizer`](rh-humanizer/SKILL.md) | Rewrite, audit, or draft text so it reads like a human wrote it. |
| [`personal-voice`](personal-voice/SKILL.md) | Make all writing match your own voice, calibrated from 5 real writing samples plus your rules on sentence length, rhythm, forbidden phrases, and tone. |
| [`copywriting`](copywriting/SKILL.md) | Write persuasive copy using the principles of six copywriting masters (Ogilvy, Hopkins, Halbert, Schwartz, Sugarman, Bly). |
| [`write-like-satya`](write-like-satya/SKILL.md) | Ghostwrite LinkedIn posts in the voice of Satya Nadella: measured executive optimism, mission framing, concrete numbers, gracious credit. |
| [`fact-checker`](fact-checker/SKILL.md) | Extract and verify every factual claim in a draft against primary sources; returns a claim-by-claim verdict report plus a corrected version. |

### LinkedIn and social

| Skill | What it does |
|---|---|
| [`linkedin-content`](linkedin-content/SKILL.md) | Write high-performing LinkedIn posts using a structured research-to-publish workflow. |
| [`linkedin-hook`](linkedin-hook/SKILL.md) | Generate LinkedIn post hooks, the first 2 lines that decide whether anyone reads your post. |
| [`linkedin-post-report`](linkedin-post-report/SKILL.md) | Turn an Apify "LinkedIn profile posts" export (CSV or XLSX) into a decision-ready analytics report plus a reusable SOP for the next post. |
| [`my-viral-post`](my-viral-post/SKILL.md) | Write a new LinkedIn post in a specific person's proven style, using the patterns from their own content report and SOP. |
| [`viral-recipe`](viral-recipe/SKILL.md) | Capture the "recipe" of a single post that went viral, then reproduce it for any new topic or person. |
| [`hormozi-viral-1`](hormozi-viral-1/SKILL.md) | Generate a LinkedIn-first post on the recipe behind Alex Hormozi's "I've built wealth without..." post: a contrarian list of things you did without, then the few things that matter. |

### Decks, visuals and motion

| Skill | What it does |
|---|---|
| [`hitl-deck`](hitl-deck/SKILL.md) | Build a consulting-grade PowerPoint (.pptx) in the Human in the Loop look: IBM Plex, one AI-blue accent, one idea per slide, a real thesis headline, speaker notes on every slide. |
| [`chaos-to-keynote`](chaos-to-keynote/SKILL.md) | Turn a messy brain dump (usually a voice memo dictated in a taxi) into a CFO-grade presentation. |
| [`deck-builder`](deck-builder/SKILL.md) | Build presentation decks end to end: outline first, then generate in Gamma. |
| [`hitl-infographic`](hitl-infographic/SKILL.md) | Make any infographic or LinkedIn carousel in the Human in the Loop brand and prove it reads in a phone feed: 2x PNG, vector PDF and a QA proof sheet. |
| [`infographic-builder`](infographic-builder/SKILL.md) | Turn text into a single polished infographic (1080x1350 PNG) for social feeds, reports, and educational sharing. |
| [`hitl-thumbnail`](hitl-thumbnail/SKILL.md) | Design a newsletter cover image and prove it works both tiny (a 350px archive card) and large (beehiiv, LinkedIn, OG). |
| [`hitl-design`](hitl-design/SKILL.md) | Design carousels, banners, OG images, newsletter headers, web heroes and page mockups directly on the Paper canvas (app.paper.design). |
| [`emil-kowalski-motion`](emil-kowalski-motion/SKILL.md) | Web motion design in the style of Emil Kowalski (Sonner, Vaul, "Animations on the Web"). |

### Research and strategy

| Skill | What it does |
|---|---|
| [`deep-research-synthesizer`](deep-research-synthesizer/SKILL.md) | Synthesize large source sets: filter noise, find patterns, judge source quality, produce actionable, well-cited summaries. |
| [`reddit-researcher`](reddit-researcher/SKILL.md) | Research the last 30 days across Reddit, X, YouTube, LinkedIn, Hacker News, the web and TechCrunch, deduplicated and cited. |
| [`scrape`](scrape/SKILL.md) | Fetch any URL as clean, verbatim markdown (HTML, JavaScript apps, PDFs, Word/PowerPoint/Excel). |
| [`client-brief`](client-brief/SKILL.md) | Build a pre-meeting brief on a prospect before a call. |
| [`marketing-genius`](marketing-genius/SKILL.md) | Apply frameworks from 13 marketing books (Blue Ocean Strategy, Positioning, Influence, StoryBrand, $100M Offers, Purple Cow, and more) to any marketing decision. |
| [`spark-idea`](spark-idea/SKILL.md) | Run a business idea through the SPARK method, from raw idea to a researched, red-teamed Idea Dossier on your Notion idea board. |
| [`negotiation`](negotiation/SKILL.md) | Build multi-expert negotiation playbooks for a deal (template: fill in the `[ PLACEHOLDERS ]` for your deal type and name first). |

### Working with Claude

| Skill | What it does |
|---|---|
| [`grill-me`](grill-me/SKILL.md) | Interview you with 10-15 targeted questions BEFORE building anything, confirm a short spec, then build. |
| [`handoff`](handoff/SKILL.md) | Compress the current conversation into a structured handoff document so a new session, a colleague, or future-you can resume without losing decisions. |
| [`how-to`](how-to/SKILL.md) | Turn any "I want to do X with Claude but I don't know how" into a finished result you built with your own hands. |
| [`meeting-notes`](meeting-notes/SKILL.md) | Turn a meeting from a connected tool into a clean summary with action items. |
| [`pmo-status-reporting`](pmo-status-reporting/SKILL.md) | Turn raw project inputs into honest, exec-ready PMO reports: weekly status, one-pagers, RAID logs, steering-committee packs. |
| [`excel-style`](excel-style/SKILL.md) | My spreadsheet style for Excel trackers and dashboards. |
| [`prompt-claude`](prompt-claude/SKILL.md) | Apply Anthropic's official prompting best practices when writing or improving prompts for Claude. |
| [`prompt-master`](prompt-master/SKILL.md) | Restructure a rambling request into a clean task spec BEFORE executing it, so nothing buried in the dump gets lost. |
| [`47`](47/SKILL.md) / [`48`](48/SKILL.md) | Turn a rough idea into a finished, ready-to-send prompt tuned for Opus 4.7 / 4.8 in the chat app. |
| [`write-a-skill`](write-a-skill/SKILL.md) | Turn a plain-language description of a behavior into an installable SKILL.md that follows Anthropic's skill-authoring best practices. |

---

## Before you use them

- **`hitl-*` and `chaos-to-keynote`** are built for my brand (IBM Plex, AI Blue `#0F62FE`, white). They work as-is, but swap the colours and fonts for yours. Some point at brand files in my local folders (`~/OS/human-in-the-loop/...`) that are not in this repo; change those paths or drop the references.
- **`chaos-to-keynote`**: run `npm install` in `chaos-to-keynote/scripts/` once.
- **`hitl-deck`** needs `npm i pptxgenjs`; **`hitl-infographic` / `hitl-thumbnail`** need Python Playwright (`pip install playwright && playwright install chromium`) and `pymupdf`. Their OCR legibility check compiles itself from the `.swift` source on first run (macOS).
- **`hitl-design`** draws on the [Paper](https://paper.design) canvas and needs the Paper MCP server.
- **`scrape`** wraps my own `scrape` CLI, which is not included. Point it at any URL-to-markdown tool you have, or let Claude use its web fetch.
- **`reddit-researcher`** and **`linkedin-post-report`** expect Apify data (an Apify token, or an exported CSV/XLSX).
- **`deck-builder`** generates in Gamma; **`spark-idea`** pushes to a Notion board; **`meeting-notes`** reads from a connected meeting tool. Connect those, or the skill stops at the draft.
- **`personal-voice`**, **`anti-ai-slop`** and **`excel-style`** carry my own rules. Read them, then rewrite the rules for your voice.

Skills are instructions you're handing your agent: read what each one does before you install it. Start with two, see how they change your sessions, then add more. You don't need them all.

---

## Third-party skills I also run

Not copied here; get them from the source.

| Skills | Source |
|---|---|
| Anthropic's official skills (docx, pptx, xlsx, pdf, skill-creator, frontend-design, ...) | [anthropics/skills](https://github.com/anthropics/skills) |
| GSD (spec-driven project workflow, `/gsd-*`) | [gsd-build/get-shit-done](https://github.com/gsd-build/get-shit-done) |
| impeccable (frontend design vocabulary) | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) |
| frontend-slides (HTML slide decks) | [zarazhangrui/frontend-slides](https://github.com/zarazhangrui/frontend-slides) |
| humanizer | [blader/humanizer](https://github.com/blader/humanizer) |
| obsidian-second-brain | [eugeniughelbur/obsidian-second-brain](https://github.com/eugeniughelbur/obsidian-second-brain) |
| Higgsfield (image, video, brand kit) | [higgsfield-ai/skills](https://github.com/higgsfield-ai/skills) |
| taste design skills (design-taste-frontend, minimalist-ui, ...) | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) |

---

*Andreas Horn · [Human in the Loop](https://hitl.es)*
