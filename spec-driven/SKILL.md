---
name: spec-driven
description: Run the spec-driven loop — constitution, spec, clarify, plan, tasks, implement, verify — before Claude writes code. Use when the knowledge needed lives in documents or people rather than in the codebase, and when wrong output would still be structurally valid: format conversions, data migrations, API bridges, pricing and billing rules, report generators, compliance logic.
user-invocable: true
---

# Spec-driven development

This is the skill for work where **wrong output looks exactly like right output**.

Most bad code announces itself. It crashes, fails a test, or trips a type checker. But a
whole class of work fails silently: a converter that writes millimetres where the format
mandates metres, a pricing rule that applies a discount before tax instead of after, a
migration that maps a nullable column to a default. Every one of those produces valid,
well-formed, confidently structured output that is wrong.

Claude is fast at exactly this kind of code and cannot tell when it has guessed. The
knowledge that would prevent the guess — the unit, the convention, the business rule —
is not in the codebase. It is in a specification document, a standard, or a colleague's
head. So the guess has to be preempted, not caught.

## The loop

```
constitution → spec → clarify → plan → tasks → implement → verify
   rules       what     ask      how    steps    code      prove
```

Everything left of "plan" is intent, and only the user can supply it. Everything from
"plan" rightward, Claude does faster than the user can type. **The failure mode this
skill prevents is starting at "implement"** — the stage that feels most productive and
where Claude's judgement is worth least.

## What Claude must do

### 1. Constitution — the rules that never change

Rules that hold for every task in this codebase, so no prompt has to restate them:
language and version, layout, what is forbidden, how work is verified, how ambiguity is
handled. Keep it to one page.

**Every rule must be falsifiable.** "Write clean code" is a preference. "Every value
written to the output traces to a mapping row or a comment naming the requirement" is a
rule, because a reviewer could prove it was violated.

### 2. Spec — what and why, never how

Numbered requirements. Each one states the claim, why it holds, and how it could be
shown false:

> **R-01 — Units.** All lengths are written in metres, converted from the source's
> millimetres.
> *Why:* the target format mandates SI; the source does not carry units in-band, so an
> unconverted value is indistinguishable from a converted one.
> *Falsifiable by:* pitch reads 0.0006, not 0.6.

The *falsifiable by* line becomes a test later. Writing it changes how the requirement
gets written.

**No file names, no function names, no library choices.** The moment those appear, the
spec has become code in prose and stops being reviewable by anyone who is not already a
programmer. Those decisions belong in the plan.

Aim for 8–15 requirements for a task of a few hundred lines. Three means headlines;
forty means code in prose.

### 3. Clarify — ask before coding

**This is the stage that earns the skill.** Before writing any code, read the spec back
and list every decision the spec does not determine. For each: what would you assume, and
what breaks if the assumption is wrong?

Then sort every item into exactly one of three states, and leave none implicit:

| State | Meaning | Where it goes |
|---|---|---|
| **Answered** | The user knows | A new or amended requirement |
| **Assumed** | Decidable now, with the blast radius recorded | The spec's assumptions section |
| **Asked** | Only someone outside the room knows | An open-questions log, with an owner |

Proceeding with open **Asked** items is fine. Proceeding with *undocumented* ones is not.
Never silently pick one and move on — that is the exact failure this skill exists to
prevent.

### 4. Plan — now, how

Module layout, order of construction, dependencies, verification strategy. **Every step
must trace to a requirement.** A step that does not is either scope creep or an
unwritten requirement — and it is worth stopping to find out which.

### 5. Tasks — small, ordered, provable

Each names the requirements it satisfies and how it is proved. **The first task writes
the tests**, derived from the *falsifiable by* lines. Not the implementation.

### 6. Implement — then review against the spec, not against itself

Write the code. Tag every non-obvious line with a comment naming the requirement behind
it. Then review in this order, which is not the order that feels natural:

1. Read the spec first, one requirement at a time, and find the line that satisfies it.
   A requirement with no line is unimplemented.
2. Then invert it: find any non-obvious line with no requirement behind it. **That line
   is a decision nobody made.** Correct code with no requirement behind it is still a
   defect — it is right by luck, and luck does not survive the next change.

Reading the code top to bottom first does not work. It reads well, and the reader nods
along.

### 7. Verify — two questions, kept separate

Structural checks — schema validators, type checkers, linters, conformance tools — answer
*is this well-formed*. They are cheap, often downloadable, and **they cannot answer
whether the output is what was meant**, because formats rarely record units, conventions
or intent.

Only the acceptance tests derived from the spec answer the second question. Keep the two
commands separate and say which is which when reporting results. Merging them into one
`make check` loses the ability to tell the questions apart — and the second question is
the one the whole practice exists to answer.

## When to use it

Use it when the knowledge needed is not in the codebase, and when wrong output would pass
every automated check you have. Format conversions and data migrations, API version
bridges, pricing, tax and billing rules, report and invoice generation, compliance and
regulatory logic, anything implementing an external standard.

The tell is this question: *if this were subtly wrong, what would tell me?* If the answer
is "a customer, eventually," run the loop.

## When to skip it

Skip it when the code declares its own failures. A CSS fix, a log format tweak, a
refactor with a green test suite behind it, a one-line constant, anything where wrong is
obvious in under a minute.

**The ceremony is not the point, and applying it everywhere discredits it where it
matters.** Two hours of specification to protect 250 lines is correct when those lines
produce a number someone acts on. It is waste when they produce a button that is either
blue or not.

Match the rigour to the cost of being silently wrong.

Curated for The Agentic AI Cohort by Andreas Horn.
