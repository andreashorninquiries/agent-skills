# Slide outline

Twelve slides for the whole day. Blocks 2 through 9 are hands-on and need no slides —
the run sheet in `FACILITATOR-GUIDE.md` carries them.

---

**1 — Title**
Spec-driven development, hands on · UltraVision → ONDE · 4 hours

**2 — The live demo** *(no slide — do this on a terminal)*
One prompt, one plausible converter, one minute. Open the output in an HDF5 viewer.
> "I have no idea whether this is right, and neither do you."

**3 — Why nobody in this room can review it**
Reviewing means knowing what it should contain. That was never written down.
The knowledge is in two PDFs and in someone's head — not in the code, not in the model.

**4 — The loop**
```
constitution → spec → clarify → plan → tasks → implement → verify
   rules       what     ask      how    steps    agent      prove
```
Left of "plan": only you. From "plan" rightward: faster than you can type.

**5 — The one rule**
A spec says **what and why**. A plan says **how**.
The moment a filename appears in your spec, you are writing code in prose.

**6 — The case** *(Block 1)*
Frédéric's email, read verbatim. Four documents, no index.
Sort them: target / source / context / noise.

**7 — The scope table** *(Block 1)*
One path through both systems. Narrowing is the first spec decision, and the
highest-leverage one you make today.

**8 — Conformant ≠ correct** *(Block 8 — the demo, not the slide, does the work)*
```
python -m onde_check out/naive.onde     →  PASS, 0 errors
pytest tests                            →  7 failed
```
The probe is 1000× too big. The checker cannot see it. HDF5 stores no units.

**9 — The general form** *(Block 8)*
Schema validators, type checkers, linters: *is this well-formed?*
Your specification: *is this what we meant?*
As agents make well-formed output free, only the second question is left.

**10 — The Magnifi request** *(Block 9)*
Same core architecture, eddy current instead of ultrasound.
What survives? Constitution, plan, test harness, units requirement.
What goes? The code — and nobody minds.

**11 — What it cost**
Two hours of specification, eleven minutes of implementation.
Worth it here because wrong numbers become wrong inspection reports.
Not worth it for a CSS fix.

**12 — Monday**
One thing you will do differently. Say it out loud.
