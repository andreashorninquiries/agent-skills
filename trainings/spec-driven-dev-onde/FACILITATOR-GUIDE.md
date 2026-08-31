# Facilitator guide — 4 hours, minute by minute

**Format** 4 hours, one break. 6–14 participants in pairs, one machine per pair.
**Room** Projector, whiteboard, a wall for the mapping table. Chairs that let pairs turn to each other.
**You need** One facilitator per 5 pairs. A domain expert on call for 20 minutes at 10:50 — see Block 5.

---

## What this training is actually teaching

Not "how to use a coding agent." Everyone in the room can already get an agent to write
250 lines of Python that reads a file and writes another file. They will do that today
in about eleven minutes.

The lesson is that **the eleven minutes are not the job**. The job is knowing what those
250 lines should contain, being able to state it before the code exists, and being able
to prove afterwards that the code says what you meant. Spec-driven development is the
practice that makes those three things the same activity.

Participants leave believing this only if they *feel* it. The schedule is built around
three moments where they feel it:

| Moment | Block | What lands |
|---|---|---|
| The agent asks a question they cannot answer | 4 | Their domain knowledge is the bottleneck, not their typing |
| A conformant file fails seven acceptance tests | 8 | Passing checks is not being right |
| The Magnifi request arrives with 15 minutes left | 9 | The spec was the asset; the code was disposable |

**Everything else in the day exists to set those three up.** If you fall behind, protect
them in that order and cut elsewhere. Cut guidance is in each block.

---

## Before the day

Send one week ahead:

- `case/00-case-brief.md` and `case/02-domain-primer.md` — genuinely ask them to read it
- Setup instructions (below). **Verify by asking for a screenshot of a passing `--check`**

```bash
git clone <this-repo> && cd trainings/spec-driven-dev-onde/starter-kit
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
./get_onde_spec.sh            # clones COFREND/ONDE-format
python make_fixture.py        # generates data/weld_scan.uvdata (~10 MB)
python -m onde_check --help
```

Every pair must arrive with this working. **A pair that installs h5py at 09:20 loses the
first lab, and the first lab is where the framing sticks.** If your venue's network is
unreliable, bring the fixture and the ONDE checkout on USB sticks.

Your own preparation, the evening before:

- Run the full reference flow once (`solution/convert.py`, then the checker, then pytest)
- Run `solution/make_naive_demo.py` and confirm the naive file passes the checker and
  fails 7 tests. **Block 8 is built on this. Never present it unrehearsed.**
- Read `artifacts/CLARIFY.md` — you play Frédéric all morning and need his answers ready

---

## Run sheet

Times assume a 09:00 start. The three protected moments are marked ★.

| | Time | Min | Block | Mode |
|---|---|---|---|---|
| 0 | 09:00 | 15 | Framing: why the code is not the deliverable | talk |
| 1 | 09:15 | 15 | The case and the pile of documents | talk + sort |
| 2 | 09:30 | 20 | **Lab 1** — Constitution | hands-on |
| 3 | 09:50 | 30 | **Lab 2** — Write the spec | hands-on |
| 4 | 10:20 | 15 | ★ **Lab 3** — The clarification gate | hands-on |
| — | 10:35 | 15 | Break | |
| 5 | 10:50 | 30 | **Lab 4** — The mapping table | hands-on + expert |
| 6 | 11:20 | 20 | **Lab 5** — Plan and tasks | hands-on |
| 7 | 11:40 | 40 | **Lab 6** — Implement | hands-on |
| 8 | 12:20 | 20 | ★ **Lab 7** — Conformant is not correct | hands-on + demo |
| 9 | 12:40 | 15 | ★ **Lab 8** — The Magnifi change request | hands-on |
| 10 | 12:55 | 5 | Debrief | talk |

---

### Block 0 — Framing (09:00, 15 min)

Slides: `slides/OUTLINE.md`, slides 1–5.

Open with the demo, not the theory. Live, on the projector, one prompt:

> "Read this UltraVision acquisition and write it out as an ONDE HDF5 file."

Let the agent run. It produces something substantial and confident in about a minute.
Open the result in an HDF5 viewer. It looks like a real file. Then say:

> "I have no idea whether this is right, and neither do you. Nobody in this room can
> review it, because reviewing it means knowing what it was supposed to contain — and
> that was never written down. Today we write it down first."

Then the three-line definition of the loop, and nothing more theoretical than this:

```
constitution → spec → clarify → plan → tasks → implement → verify
   rules       what     ask       how    steps    agent      prove
```

**Do not explain the whole loop up front.** They will meet each stage as they need it.
Fifteen minutes of methodology at 09:00 is fifteen minutes nobody remembers.

*Behind → cut to 10 min, drop slides 4–5.*

### Block 1 — The case and the documents (09:15, 15 min)

Hand out `case/00-case-brief.md`. Read Frédéric's email aloud verbatim — the vagueness is
the point, and they will recognise it as every real handover they have received.

Then put the four materials on the whiteboard and ask the room to sort them into:
**target / source / context / noise.** Take answers; do not correct too fast. The
argument about whether the architecture diagram is context or noise is a good argument.

Land these three:

- ONDE `class_definitions/` is the target, and it is machine-readable — **the spec is
  executable, so your checker parses it rather than restating it**
- The DAL is the source, and the orange half of `ModelConfigUTMap` is out of scope
- The architecture diagram answers exactly one question — where the converter sits — and
  that answer belongs in the constitution

Show the scope table from the case brief. Say plainly: *narrowing the slice is the first
specification decision, and it is the highest-leverage one you make today.*

### Block 2 — Lab 1: Constitution (09:30, 20 min)

**Artifact** `artifacts/CONSTITUTION.md` (they start from the template)

The constitution holds the rules that are true for *every* task on this codebase, so
they never have to be restated: language and version, layout, what the agent may never
do, how the work is verified, how ambiguity is handled.

Set the exercise: **10 minutes writing, 5 minutes swapping with the next pair, 5 minutes
of plenary.** The swap matters — reading someone else's rules is when people notice their
own are unfalsifiable.

Walk the room. The failure is always the same: rules nobody could check.

> "Write clean, maintainable code" — how would a reviewer prove this was violated?
> "Follow ONDE conventions" — which one, and where is it written?

Push for rules with a test attached. Good ones from real runs:

- *Every value written to the file traces to a mapping table row, or a `SPEC:` comment naming the requirement that justifies it*
- *The agent never invents a field name; unknown source fields are dropped and listed in CLARIFY.md*
- *No code lands without an acceptance test that fails on the previous commit*

Plenary: collect three rules onto the whiteboard and leave them up all day. **Refer back
to them by name when a pair goes off the rails at 11:50.** That is what makes the
constitution feel real rather than ceremonial.

*Behind → cut the swap. Keep the plenary.*

### Block 3 — Lab 2: Write the spec (09:50, 30 min)

**Artifact** `artifacts/SPEC.md` (template with R-01 filled in as a worked example)

The rule, stated once and enforced all block: **the spec says what and why, never how.**
No file names, no function names, no library choices. Those are Block 6.

Give them the shape and let them work:

- Purpose, in two sentences
- Scope: in / out, as a table — the slice from the case brief
- Inputs and outputs, by content not by format
- **Numbered requirements, R-01 onward, each one falsifiable**
- Non-goals
- Acceptance criteria

The requirement format is the thing to enforce:

> **R-01 — Units.** All lengths, times and frequencies are written in SI base units
> (m, s, Hz), converted from the UltraVision source units named in the mapping table.
> Angles are the exception and are written in degrees.
> *Falsifiable by:* probe frequency reads 5000000.0, not 5.0.

The trailing "falsifiable by" line becomes a test in Block 7. Say so now — it changes
how they write every subsequent requirement.

Common failure to correct on the walk-round: pairs specifying the *whole* of
UltraVision. Ask "which of these will you have implemented by 12:20?" and let them cut.

At 10:15, ask each pair for their requirement count out loud. **Healthy is 8–15.** Three
means they are writing headlines; forty means they are writing code in prose.

*Behind → give them the scope table pre-filled and start at requirements.*

### Block 4 — Lab 3: The clarification gate ★ (10:20, 15 min)

**Artifact** `artifacts/CLARIFY.md`

This is the first protected moment. Do not let it get squeezed.

Instruct every pair to hand their spec to the agent with exactly this framing:

> "Read SPEC.md. Do not write any code. List every decision you would have to make that
> the spec does not determine. For each, say what you would have assumed and what would
> break if you assumed wrong."

Then stand back. Agents reliably surface between six and fifteen genuine gaps. The room
goes quiet — this is people discovering their specification was not a specification.

Each gap gets triaged into one of three rows:

| Verdict | Meaning | Action |
|---|---|---|
| **Answer** | We know this | Amend the spec, add a requirement |
| **Assume** | We can decide and document it | Record the assumption *and its blast radius* |
| **Ask** | Only the customer knows | Into `CLARIFY.md` with a name and a date |

**Play Frédéric.** When a pair raises an Ask, answer in character — some immediately,
some with "I'd have to check with the acquisition team," which is itself the realistic
and instructive answer. Suggested answers are in `artifacts/CLARIFY.md`.

The moment to amplify, loudly, to the whole room when it first happens:

> "The agent just asked you whether the wedge delay is inside `AscanStart_us`. Nobody
> here can answer that from the documents. **Ten minutes ago it would have picked one
> and written the code either way, and neither of you would ever have known.**"

*Never cut this block. Cut Block 6 instead.*

### Break (10:35, 15 min)

Genuinely 15 minutes. The second half is the demanding one.

### Block 5 — Lab 4: The mapping table (10:50, 30 min)

**Artifact** `artifacts/MAPPING.md`

The core artifact of the whole day, and the only one that would survive contact with a
real project unchanged. One row per field:

| ONDE target | Source | Transform | Requirement | Confidence |
|---|---|---|---|---|
| `ONDE_LINEAR_UT_PROBE:ELEMENT_PITCH_DIM_MAJOR` | `Probe.Pitch_mm` | × 1e-3 | R-01 | high |
| `ONDE_ULTRASONIC_SETUP:ASCAN_START` | `Digitizing.AscanStart_us` | × 1e-6, wedge delay **not** added | R-10 | **low — see CLARIFY Q3** |

Two rules make this table earn its keep:

1. **The confidence column is mandatory and must not be all-high.** A pair with no low
   rows has not understood the problem. Low rows are where the review effort goes.
2. **Every mandatory ONDE field gets a row, including the ones with no source.** "No
   source — omitted, optional" and "no source — R-06 assumes T" are both findings.

This is where the **domain expert earns their twenty minutes**. Have them circulate.
The conversations to seed if the room is quiet:

- Is the wedge the coupling medium, or is the couplant? What goes in `MEDIUM_VELOCITY`?
- `VELOCITIES` is `[L, T]` — for a shear-wave inspection, is the L velocity still needed?
- UltraVision `Rectification: "None"` — which ONDE `RECTIFICATION` value is that?
- Is `Receiver.Gain_dB` per channel and `Beam.Gain_dB` per beam additive, or is one already included in the other?

Every one of these is a real question with a real answer, and none of them is in the
documents. **This is the block where developers stop believing the agent could have done
this alone.**

*Behind → assign each pair 4 fields instead of the full table and pool on the wall.*

### Block 6 — Lab 5: Plan and tasks (11:20, 20 min)

**Artifacts** `artifacts/PLAN.md`, `artifacts/TASKS.md`

*Now* they may talk about how. Hand the spec, the mapping table and the constitution to
the agent and ask for a technical plan: module layout, order of construction, where the
HDF5 references get resolved, how it is tested.

The instruction that makes this block work:

> Review the plan against the spec. Every step must trace to a requirement. Any step
> that does not either is scope creep, or it exposes a requirement you failed to write.

The second half of that sentence is the useful one. Agents routinely propose a step
nobody specified — writing `ONDE_UT_GATE` groups from the UltraVision gates, typically —
and the right response is not always to delete it. Sometimes it is R-14.

Then tasks: small, ordered, independently verifiable. **Enforce that the first task is
"write the acceptance tests," not "write the converter."** Pairs that skip this spend
Block 8 debugging instead of learning from it.

*Behind → this is the block to cut to 10 minutes. Give them `PLAN.md` filled in and go
straight to tasks.*

### Block 7 — Lab 6: Implement (11:40, 40 min)

The agent writes the code. The pair reviews against the spec. Reversing those two roles
is the whole point of the block, and you will need to say so more than once.

Announce the review discipline up front, then hold the room to it:

- **Do not read the code first. Read the spec, then check the code satisfies it.**
- Every non-obvious line carries a `SPEC:` comment naming its requirement
- A line with no requirement behind it means the agent decided something you did not —
  find the requirement or delete the line
- **Fix defects by amending the spec and regenerating, not by patching the code.** They
  will resist this. Insist for the first two defects, then let them use judgement.

Expect and let them hit: HDF5 reference dtypes (`h5py.special_dtype(ref=...)`), string
attributes needing an explicit UTF-8 dtype, `ONDE:TYPE` needing the full inheritance
chain base-first, and chunking on a 10 MB dataset. **None of these are the lesson.** If a
pair burns 15 minutes on h5py mechanics, point them at `solution/convert.py` for that
one function. Trading a mechanical detail for the lesson is a good trade every time.

Checkpoints, called from the front:

- **11:55** — every pair should have a file that opens in `h5py`. If not, unblock directly.
- **12:10** — every pair should be running the conformance checker. Chase the stragglers.

The intended emotional shape of this block is *anticlimax*. The implementation, after
two hours of specification, is dull and fast. Say that out loud in the debrief.

### Block 8 — Lab 7: Conformant is not correct ★ (12:20, 20 min)

The second protected moment.

Most pairs reach `PASS` on the conformance checker within the first five minutes here.
Congratulate them. Then run the acceptance tests.

Then, on the projector, the rehearsed demo:

```bash
python solution/make_naive_demo.py
python -m onde_check out/naive.onde
#   PASS: 41 ONDE groups checked, 0 error(s), 0 warning(s)
ONDE_OUT=$PWD/out/naive.onde python -m pytest tests -q
#   7 failed, 11 passed
```

Let the two outputs sit on screen together and say the line the day is built on:

> "This file is fully conformant. Every mandatory field is present, every type is right,
> every allowed value is legal. The probe is 1000× too big, the focal law delays are a
> billion times too long, and every element index is off by one. **The published checker
> cannot see any of it, because HDF5 does not record units.** The only thing standing
> between you and shipping this file is the specification you wrote this morning."

Then the generalisation, which is what they take back to work:

> Conformance checkers, type checkers, linters and schema validators all answer *is this
> well-formed*. Not one of them answers *is this what we meant*. As agents make
> well-formed output nearly free, the second question is the entire job — and it can only
> be answered against something written down beforehand.

Remaining time: pairs get their own tests green. Circulate and ask for the *requirement
number* behind each failure, not the fix.

### Block 9 — Lab 8: The Magnifi change request ★ (12:40, 15 min)

The third protected moment. Deliver it as an interruption, in character, on the projector:

> **From: Frédéric Morrow — 12:40**
> "Good news, the ET group wants the same thing for Magnifi. Same core architecture,
> eddy current instead of ultrasound: no focal laws, no wedge, but the same probe,
> encoder and specimen structure. How much of what you've built today survives, and what
> do you need from me?"

They get 10 minutes. **Not to implement it** — to answer with their artifacts. Have each
pair mark every artifact **keeps / forks / rewrites** and report one line.

The answer that emerges, and it is genuinely the right one:

| Artifact | Fate | Why |
|---|---|---|
| `CONSTITUTION.md` | **keeps** | Rules are about how the team works, not about ultrasound |
| `PLAN.md` | **keeps**, mostly | Read source → build object graph → write HDF5 → verify is modality-independent |
| `TASKS.md` | keeps its shape | Same order, different nouns |
| `SPEC.md` | **forks** | Scope, inputs and half the requirements change; the units rule does not |
| `MAPPING.md` | **rewrites** | Every row is modality-specific. This is the real work, and it is the row count you quote in an estimate |
| `tests/` | keeps its harness | The `find-by-ONDE:TYPE` helpers and the conformance hook are reusable; the assertions fork |
| `convert.py` | **mostly rewrites** | And nobody minds, because it was the cheapest artifact to produce |

Land it:

> "You wrote roughly 250 lines of Python today, and you would throw nearly all of it
> away for Magnifi without a second thought. You would not throw away the constitution,
> the plan, the test harness or the units requirement. **Notice which of those the agent
> could have produced for you, and which it could not.**"

*Behind → run this as a 5-minute plenary discussion. It is still worth more than any
implementation minute you would spend instead.*

### Block 10 — Debrief (12:55, 5 min)

Round the room, one sentence each: *what will you do differently on Monday?*

Close with the honest boundary, because a training that oversells gets discounted
entirely:

> Spec-driven development is not free, and it is not for everything. You spent two hours
> specifying 250 lines. **That was worth it here because the cost of a silently wrong
> number is an inspection report that is wrong** — and because the spec is now the asset
> you hand to the ET group. For a log-format tweak or a CSS fix, skip all of it and just
> write the code.
>
> The judgement about which situation you are in is yours. That judgement is the skill —
> not the ceremony.

---

## Failure modes and what to do

| Symptom | Cause | Fix |
|---|---|---|
| A pair is still installing at 09:35 | Pre-work not verified | Pair them with a working pair. Two brains on one machine is not a downgrade |
| Spec reads like pseudocode | "What not how" not internalised | Ask them to delete every noun that is a filename. What is left is the spec |
| Agent asks nothing in Block 4 | Spec is so vague there is nothing to ask, or so long the agent skimmed | Re-prompt: "list the 10 riskiest assumptions you would make" |
| Everything high-confidence in Block 5 | Not engaging with the domain | Ask "what happens if you're wrong about this row?" until a row goes amber |
| A pair races ahead and implements in Block 3 | Strong devs, old habits | Let them. At Block 8 their file fails more tests than anyone's. Best possible outcome — get their permission and show it |
| Pytest green but checker fails | Tests written against their own output | Real bug in their process. Worth 5 public minutes |
| Room stalls on h5py mechanics | Format friction, not the lesson | Point at `solution/convert.py`. Say explicitly this is not what is being taught |
| Domain expert takes over a pair | Enthusiasm | Give them a defined role: circulate, answer, never touch the keyboard |
| "This is just waterfall" | Fair challenge, asked every time | Answer below |

**On "this is just waterfall".** Take it seriously; it is the sharpest objection and the
room will be watching how you handle it. The specs here are hours old, not months. They
change during the session — Block 4 amends them, Block 7 amends them again. What is
*not* iterative is the order: intent is written before implementation, because the agent
will otherwise fill the gap silently and at speed. Waterfall froze the spec and forbade
the loop. This freezes nothing and runs the loop faster than typing would. If it helps,
point out that the specification changed three times before lunch and nobody filed a
change request.

---

## Adapting this

**To 2 hours.** Hand out `CONSTITUTION.md`, `SPEC.md` and `PLAN.md` pre-filled. Run
Blocks 4, 5, 7, 8, 9 only. You keep all three protected moments and lose the writing
practice — an acceptable trade for an intro session.

**To a full day.** Add: a second slice after lunch (C-scan data with gates, from the same
acquisition) specified by a *different* pair than the one that implements it; then a
cross-review round where pairs run each other's converters against their own tests. The
handover exercise teaches more than the second implementation does.

**To your own codebase.** The case swaps out; the shape does not. You need a task where
(a) the required knowledge lives in documents and people rather than in the code, (b)
wrong output is structurally valid, and (c) a real second variant exists to spring at the
end. Legacy migrations, API version bridges, report generators and pricing rules all fit.
If wrong output crashes loudly, pick a different task — the lesson will not land.
