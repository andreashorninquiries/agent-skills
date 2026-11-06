# PMO Writing Standards

Status reports are read by busy people who will act on them. The writing exists to transfer a decision-ready picture as fast as possible. Every word that doesn't move the reader toward understanding or action is noise — and noise trains readers to skim, which is how a real Red gets missed.

## Fact discipline

Replace activity with outcome, and vague with specific. The pattern: a reader should never have to ask "so what?" or "by when?".

| Instead of (activity / vague) | Write (outcome / specific) |
|---|---|
| "Made significant progress on the migration" | "Migrated 6 of 8 services; final 2 by Fri 18th" |
| "The team continues to work on testing" | "UAT 60% complete; 3 P1 defects open, fixes in progress" |
| "Facing some challenges with the vendor" | "Vendor API is 2 weeks late; go-live at risk, escalation raised" |
| "Should be fine" / "on track to catch up" | "Recovery plan: add 1 engineer Mon; back on plan by 25th" |
| "Working closely with stakeholders" | "Signed off scope with Finance 12th; Legal review outstanding" |

Rules:
- **Numbers and dates, always.** Percentages, counts, and dates make status verifiable and comparable week to week. "Nearly done" is not a status.
- **Named owners, not teams.** "The team will fix it" has no accountability. "Priya owns; fix by the 20th" does.
- **Past tense for done, present for in-flight, dated future for planned.** Don't blur what's finished with what's hoped.
- **One fact per line in summaries.** Execs scan. Bury nothing in the middle of a paragraph.

## Ban list (AI-slop and PMO-slop)

These phrases signal filler and erode trust. Cut or replace every one:
- "significant progress", "great strides", "moving in the right direction"
- "we continue to", "ongoing efforts", "as always"
- "touch base", "circle back", "sync up", "align on"
- "leverage", "utilize" (use "use"), "facilitate", "in order to" (use "to")
- "it should be noted that", "it is important to highlight"
- Empty intensifiers: "very", "really", "extremely", "highly"
- Hedges that hide a slip: "hopefully", "should be", "more or less", "for the most part"

If removing a phrase loses no information, it was slop.

## Altitude: write for the reader you have

The same project produces two very different reports depending on who reads it. Cutting for altitude is not dumbing down — it's respecting the reader's decision scope.

**Executive / steering committee** — reads for 30 seconds, decides:
- Lead with overall RAG + one-line headline + the ask.
- Milestones and money, not mechanics. No sprint names, ticket numbers, or tool names.
- Every item answers "does this need me?". If not, it's one line or it's cut.

**Working level / team** — reads for detail, coordinates:
- Full RAID, dependency chains, who's doing what next.
- Mechanics are welcome; this is where "which service, which ticket" belongs.
- Still structured, still fact-disciplined — detail is not an excuse for waffle.

When you roll working-level detail up to an exec report, you're compressing many lines into one RAG + one headline. When you drill an exec summary down, you're expanding the ask into the workstreams that drive it. Same truth, different resolution.

## Structure for scannability

- **Tables over prose** for milestones, RAID, and multi-workstream roll-ups. A reader finds a date in a table instantly; in a paragraph they don't.
- **Bold the delta**, not the whole line — draw the eye to what changed.
- **Front-load every bullet** with the point; put the caveat after, never before.
- **Consistent order across periods.** Same sections, same sequence, every week — so a returning reader knows exactly where to look for "what's Red now".

## Pre-flight audit (run before handing over)

A quick self-review that catches the failures that destroy a report's credibility:

1. **Watermelon check** — does every RAG rating survive its own narrative? (See `rag-rubric.md`.) Any Green sitting above a slipped date or unowned blocker → fix the rating.
2. **Full-package check** — does every Amber/Red have what / so-what / now-what / owner / by-when? Any missing → fill or mark `[NEEDS …]`.
3. **Ask check** — is the ask unmissable and specific? If there's no ask, does it say "no decisions required" explicitly?
4. **Invention check** — is any status, date, or percentage in the report not supported by the input? If you inferred it, mark it as an assumption; if you can't support it, cut it or flag the gap.
5. **Delta check** — does the reader see what changed since last period, not just the current state?
6. **Altitude check** — is anything in here below the reader's pay grade (exec) or missing detail they need (working)?
7. **Slop check** — scan for the ban list; cut filler.

A report that passes all seven is one a reader can act on without a follow-up meeting — which is the entire point.
