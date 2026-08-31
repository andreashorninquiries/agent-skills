# Case brief — UltraVision to ONDE

*Hand this out at the start. It is everything the participants get before the first lab.*

---

## The ask

Eddyfi Technologies builds **UltraVision**, the acquisition and analysis software for
their phased-array ultrasonic instruments. Inspection data lands in UltraVision's own
file format, and it stays there.

COFREND and EPRI have published **ONDE** (Open Non Destructive Evaluation) — an open,
HDF5-based format for ultrasonic data, built so that inspection data can be re-analysed
in a different vendor's software and still be readable in twenty years. Customers,
increasingly, ask for it.

> Your team has been asked to build the exporter: **read an UltraVision acquisition,
> write a conformant `.onde` file.**

Nothing about that sentence is technically hard. There is no algorithm to invent, no
performance target, no distributed system. It is a mapping problem — and mapping
problems are exactly where teams working with coding agents come unstuck, because the
agent will produce plausible, well-structured, confidently wrong code at a speed you
cannot review.

That is why this case was chosen.

## Why this case is the right one for spec-driven development

A conversion is the purest possible test of a specification, for three reasons:

1. **The knowledge is not in the code.** Nothing in the UltraVision source tells you
   that `Pitch_mm` becomes `ELEMENT_PITCH_DIM_MAJOR` in metres. That lives in two PDFs
   and in the head of whoever has been doing UT for fifteen years. An agent cannot infer
   it, cannot look it up, and will not tell you it guessed.

2. **Wrong output looks exactly like right output.** A `.onde` file with every length in
   millimetres opens cleanly in any HDF5 viewer, passes the published conformance
   checker, and reports flaws at a thousand times the correct depth. There is no crash,
   no stack trace, no red test — until an inspector acts on the wrong number.

3. **The requirements really are stable.** Unlike most software, the target here is a
   published document. If you cannot write a precise specification for *this*, the
   problem is the practice, not the domain.

## Scope for today — the vertical slice

UltraVision covers conventional UT, phased array, TFM, TOFD, multi-group setups and
several specimen geometries. ONDE has 40 classes. You will implement **one path through
both**, end to end:

| | In scope today | Out of scope |
|---|---|---|
| Modality | Phased array, sectorial (S-scan) | TFM, TOFD, conventional UT |
| Data | A-scans, raw | C-scans, T-scans, gates results |
| Probe | One linear array on a wedge | Matrix, dual, immersion |
| Specimen | Flat plate | Cylinder, weld geometry, CAD |
| Scan | One-line encoded scan | Raster, free-running, multi-axis |
| Groups | One channel | Multi-group |

One acquisition. 101 encoder positions, 31 beams, 2000 samples per A-scan. Roughly 250
lines of Python at the end of it.

**A narrow slice is not a simplification of the exercise — it is the first
specification decision you make, and you will make it in Block 3.** A team that tries to
specify all of UltraVision writes nothing usable in four hours. A team that specifies
one path can extend it on Monday.

## What "done" looks like at 13:00

- `convert.py` turns `weld_scan.uvdata` into `weld_scan.onde`
- `python -m onde_check out/weld_scan.onde` reports **PASS**
- `python -m pytest tests` reports **18 passed**
- `SPEC.md` contains a numbered requirement for every non-obvious decision the code
  makes, and every `SPEC:` comment in the code names one
- `CLARIFY.md` lists the questions you could not answer yourselves, with the answer or
  the assumption you shipped instead

The last two are the deliverable. The code is the by-product.

## The trap, stated in advance

You will be told this at the start, and you will fall into it anyway. That is the
lesson, and it is cheaper to learn here than in a release.

**Your converter will pass the conformance checker before it is correct.** The checker
validates structure against the published ONDE class definitions. It cannot validate
meaning, because HDF5 stores no units — a pitch of `0.6` and a pitch of `0.0006` are
equally valid files, and only one of them is a probe.

Everything the checker cannot see has to come from your specification.
