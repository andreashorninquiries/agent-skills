# Constitution — UltraVision to ONDE exporter

*Block 2 artifact. Rules that hold for every task on this codebase, so that no prompt
ever has to restate them. Keep it under one page — a constitution nobody re-reads is
decoration.*

**The test for every rule below: could a reviewer prove it was violated?** If not, it is
a preference, and preferences do not belong here.

---

## 1. Scope of this codebase

The converter is a **consumer of the Data Access Library**, in the same position as the
Data Server and the views in the UT Core architecture. It reads an acquisition that
already exists.

Therefore, and permanently:

- It never writes to, reconfigures, or triggers the instrument
- It has no real-time constraint and must not assume it is the only reader
- It reads through the DAL API only, never by parsing UltraVision files directly

## 2. Technical rules

- Python 3.11+, standard library plus `h5py`, `numpy`, `pyyaml`, `pytest`. **New
  dependencies require a line in `PLAN.md` saying what they replace**
- Type hints on every public function
- No network access at runtime. The ONDE specification is a local checkout
- Raw A-scan data is copied without modification. Scaling, rectification and filtering
  travel as metadata, never applied to the samples

## 3. Rules for the agent

- **Never invent a field name.** Every ONDE field written must exist in
  `class_definitions/`. Every source field read must exist in the DAL object
- **Never guess a unit.** If the source unit is not named in the mapping table, stop and
  ask
- **Unknown source fields are dropped, not approximated**, and each one is listed in
  `CLARIFY.md`
- **Every written value traces to a row in `MAPPING.md`**, or to a `SPEC:` comment naming
  the requirement that justifies it. A value with neither is a defect regardless of
  whether it is correct
- When the spec is silent, **ask before coding**. A question costs a minute; a silent
  assumption costs a release

## 4. Verification

- No code lands without an acceptance test that fails on the previous commit
- `python -m onde_check <file>` must pass. **Passing it is necessary and not
  sufficient — it validates structure, never meaning**
- Correctness claims are made by tests named after the requirement they prove
  (`test_r01_...`), so a failure names the broken requirement, not the broken line

## 5. Handling ambiguity

Every ambiguity is resolved into exactly one of three states, and never left implicit:

| State | Meaning | Where it goes |
|---|---|---|
| **Answered** | We know it | A numbered requirement in `SPEC.md` |
| **Assumed** | We decided it, and we record what breaks if we are wrong | `SPEC.md` assumptions section |
| **Asked** | Only the customer knows | `CLARIFY.md`, with an owner and a date |

Shipping with open **Asked** items is allowed. Shipping with *undocumented* ones is not.

---

*Pairs: replace this file with your own. Keep rule 3 and rule 5 — the rest is yours to
argue about.*
