# Participant guide

Everything you need during the session. Read Block 0 now; read each block when you get
to it.

---

## The loop

```
constitution → spec → clarify → plan → tasks → implement → verify
    rules       what    ask      how    steps    agent      prove
```

Seven stages, two halves. **Everything left of "plan" is about intent, and only you can
supply it. Everything from "plan" rightward, the agent does faster than you can.**

The mistake this training exists to correct is starting at "implement" — because that is
the stage where an agent feels most impressive, and it is the stage where your judgement
is worth least.

## The one rule that decides whether this works

> **A specification says what and why. A plan says how.**

The moment a file name, a function name, or a library appears in your spec, you are
writing code in prose. You will do this in Block 3. Delete every noun that is a
filename; what remains is the specification.

## What good looks like, by artifact

**Constitution** — rules a reviewer could prove were violated. "Write clean code" is not
a rule. "Every value written traces to a mapping row or a `SPEC:` comment" is.

**Spec** — 8 to 15 numbered requirements, each with a *why* and a *falsifiable by*. The
*falsifiable by* line becomes a test. Write it as though someone will hold you to it,
because in Block 7 they will.

**Clarify** — every ambiguity in one of three states: answered, assumed, or asked.
Shipping with open questions is fine. Shipping with invisible ones is not.

**Mapping** — one row per field, with a confidence column that is not all `high`. The
low rows are the deliverable; the high rows are typing.

**Plan** — every step traces to a requirement. A step that does not is scope creep, or a
requirement you forgot to write. Both are worth finding.

**Tasks** — small, ordered, independently verifiable. The first one writes tests.

## Working with the agent, by stage

| Stage | You do | The agent does |
|---|---|---|
| Constitution | Write it | Nothing. It is your judgement |
| Spec | Write it | Nothing yet |
| Clarify | Answer, or record the question | **Ask.** This is where it earns its keep |
| Plan | Review against the spec | Draft it |
| Tasks | Reorder, split | Draft them |
| Implement | Review against the spec | Write the code |
| Verify | Interpret the failures | Run the checks |

The prompt that makes Block 4 work, used verbatim:

> Read SPEC.md. Do not write any code. List every decision you would have to make that
> the spec does not determine. For each, say what you would have assumed and what would
> break if you assumed wrong.

## Reviewing code you did not write

You will have 250 lines of plausible Python and twenty minutes. Do not read it
top to bottom — you will nod along, because it reads well. That is the trap.

Instead:

1. **Read the spec first.** Take one requirement at a time.
2. **Find the line that satisfies it.** If you cannot, the requirement is unimplemented.
3. **Then invert it:** find any line that does something non-obvious with no `SPEC:`
   comment. That line is a decision the agent made and you did not.

Step 3 is where the bugs are. Correct code with no requirement behind it is still a
defect — it is right by luck, and luck does not survive the next change.

**Fix defects by amending the spec and regenerating, not by patching the code.** It will
feel slower for the first two. It is not, and the reason is Block 9.

## Commands

```bash
python make_fixture.py                    # once, generates the acquisition
python convert.py data/weld_scan.uvdata out/weld_scan.onde

python -m onde_check out/weld_scan.onde   # structure: is it well-formed ONDE?
python -m pytest tests -q                 # meaning: is it what we specified?
```

**Two commands, two different questions.** The first is downloadable and free. The second
only exists because you wrote a specification. Keep them separate — the day you merge
them into one `make check`, you lose the ability to tell the questions apart.

## When you are stuck

- **Stuck on h5py mechanics** (references, string dtypes, chunking) — ask a facilitator
  or look at `solution/convert.py` for that one function. **This is not what is being
  taught.** Trade it away.
- **Stuck on a domain question** — that is the exercise. Write it in `CLARIFY.md`, decide
  an assumption, record what breaks if it is wrong, keep moving.
- **Agent producing something you cannot review** — it is working from too little. Go back
  to the spec, add the missing requirement, regenerate.
- **Behind on time** — cut scope, not rigour. A specified and tested probe group beats a
  complete converter nobody can vouch for.

## What you are being asked to notice

By 13:00 you will have written roughly 250 lines of Python in about eleven minutes of
agent time, after two hours of specification. That ratio is the point, and it feels
wrong the first time.

Then the Magnifi request arrives, and you throw the 250 lines away without minding —
while keeping the constitution, the plan, the test harness and the units requirement.

**Notice which of those the agent could have produced for you, and which it could not.**
That is the whole training.
