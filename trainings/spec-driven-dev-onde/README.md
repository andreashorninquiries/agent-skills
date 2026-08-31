# Spec-driven development — a 4-hour hands-on training

A complete, runnable training built on one real case: **export an UltraVision phased-array
ultrasonic acquisition to the open ONDE format.**

Participants leave having written a specification, had a coding agent implement it, and
watched a fully conformant output file fail seven of their own acceptance tests.

---

## Why this case

Most agent-coding training uses a toy that any competent developer could have written by
hand, which teaches nothing about where agents actually break. This one has three
properties that toys do not:

1. **The knowledge is not in the code.** Nothing in the source tells you that
   `Pitch_mm` becomes `ELEMENT_PITCH_DIM_MAJOR` in metres. It lives in two specification
   documents and in the head of a fifteen-year ultrasonics engineer. An agent cannot
   infer it and will not tell you it guessed.
2. **Wrong output is structurally valid.** A `.onde` file with every length in
   millimetres opens cleanly, passes the published conformance checker, and reports flaws
   at a thousand times the correct depth. No crash, no red test.
3. **A real second variant exists.** The customer's aside — "we may adapt this for
   Magnifi, both share the same core architecture" — becomes a change request sprung with
   15 minutes left, and it is what proves the specification was the asset.

The target format is real: [ONDE](https://github.com/COFREND/ONDE-format), a COFREND/EPRI
open format for NDE data, published as machine-readable YAML class definitions. The
conformance checker in this kit parses those definitions rather than restating them, so it
is exactly as current as the specification.

## What is here

| Path | What it is |
|---|---|
| `FACILITATOR-GUIDE.md` | Minute-by-minute run sheet, talk tracks, failure modes, and how to cut when you fall behind |
| `PARTICIPANT-GUIDE.md` | The loop, what good looks like per artifact, how to review code you did not write |
| `case/` | The case brief, the sorted document inventory, and a UT primer for non-domain developers |
| `artifacts/` | The six templates participants fill in — constitution, spec, clarify, mapping, plan, tasks |
| `starter-kit/` | Runnable: the SDK stub, the fixture generator, the conformance checker, the acceptance tests |
| `solution/` | Reference converter and the "silent spec" demo. Facilitator only |
| `slides/` | Twelve slides for the whole day |

## The shape of the day

| Block | Min | What happens |
|---|---|---|
| 0–1 | 30 | Framing, and sorting the pile of documents the customer sent |
| 2 | 20 | **Constitution** — rules a reviewer could prove were violated |
| 3 | 30 | **Spec** — numbered, falsifiable requirements. What and why, never how |
| 4 | 15 | ★ **Clarify** — the agent asks what the spec does not determine, and some questions nobody in the room can answer |
| 5 | 30 | **Mapping table** — one row per field, with a confidence column. The domain expert earns their keep |
| 6 | 20 | **Plan and tasks** — now, finally, *how* |
| 7 | 40 | **Implement** — the agent writes; the pair reviews against the spec |
| 8 | 20 | ★ **Conformant is not correct** — a PASS and seven failures on the same file |
| 9 | 15 | ★ **The Magnifi request** — what survives, what you throw away |
| 10 | 5 | Debrief |

★ = the three moments the day is built around. If you fall behind, protect these and cut
elsewhere; the guide says exactly what to cut.

## Try it in five minutes

```bash
cd starter-kit
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
./get_onde_spec.sh && python make_fixture.py

python ../solution/convert.py data/weld_scan.uvdata out/weld_scan.onde
python -m onde_check out/weld_scan.onde     # PASS: 41 groups, 0 errors
python -m pytest tests -q                    # 18 passed
```

Then the demo the whole training turns on — the same converter with nine
specification decisions removed, which is what an agent writes when the spec is silent
about them:

```bash
python ../solution/make_naive_demo.py
python -m onde_check out/naive.onde          # PASS: 41 groups, 0 errors
ONDE_OUT=$PWD/out/naive.onde python -m pytest tests -q   # 7 failed, 11 passed
```

Same PASS. The probe is 1000× too big, the focal law delays are a billion times too long,
and every element index is off by one. **The published checker cannot see any of it,
because HDF5 stores no units.**

That gap is the whole subject. Schema validators, type checkers and linters answer *is
this well-formed*. Nothing downloadable answers *is this what we meant* — and as agents
make well-formed output nearly free, the second question becomes the entire job.

## Adapting it to your own codebase

The case swaps out; the shape does not. You need a task where the required knowledge
lives in documents and people rather than in the code, where wrong output is
structurally valid, and where a real second variant exists to spring at the end. Legacy
migrations, API version bridges, report generators and pricing rules all qualify.

**If wrong output crashes loudly, pick a different task** — the central lesson will not
land.

`FACILITATOR-GUIDE.md` has variants for 2 hours and for a full day.

---

Case materials courtesy of Frédéric Morrow, Eddyfi Technologies.
ONDE format © COFREND, MIT licensed.

Curated for The Agentic AI Cohort by Andreas Horn.
