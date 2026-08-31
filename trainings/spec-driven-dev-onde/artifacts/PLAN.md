# Technical plan

*Block 6 artifact. **Now** we talk about how. Every step traces to a requirement — a step
that does not is either scope creep, or a requirement you failed to write.*

---

## Approach

Build the whole ONDE object graph in memory first, then write it in one pass, because
HDF5 object references require the target group to exist before anything can point at
it. Writing in dependency order removes that problem entirely and is the only real
architectural constraint in the exercise.

**Dependency order:** component → coupling → probe → trajectory → geometric setup →
focal laws → phased-array setup → ultrasonic setup → setup → amplitude dimension →
dataset.

The dataset comes last because it points at the setup, which points at everything else.

## Modules

| Module | Responsibility | Requirements |
|---|---|---|
| `uvdata_stub/` | Read the acquisition. **At the real engagement this is the UltraVision SDK — the boundary exists so that swap costs nothing** | — |
| `convert.py` | Map and write. One function per ONDE group | R-01 … R-13 |
| `onde_check/` | Structural conformance against the ONDE class definitions | acceptance 1 |
| `tests/` | Acceptance tests, one per requirement | acceptance 2, 3 |

## Decisions

**Units are converted at the point of writing, not at the point of reading.** The source
object keeps UltraVision's units and its unit-bearing names (`Pitch_mm`); the conversion
sits next to the `SPEC:` comment that justifies it. Converting on read would scatter the
decision across the reader and make R-01 unreviewable. *(R-01)*

**The checker parses `class_definitions/` rather than restating the rules.** A checker
containing a hand-copied list of mandatory fields is a second specification that drifts.
*(constitution §4)*

**Tests look objects up by `ONDE:TYPE`, never by HDF5 path.** Group names are free in
ONDE. A test asserting on `/probe` tests our naming choices instead of the format.

**Raw data is written with gzip-3 and chunked per dataframe.** Matches the ONDE
specification's stated compression options, and per-dataframe chunks match how analysis
tools read: one position at a time. *(R-13)*

## Verification

1. `python -m onde_check out/weld_scan.onde` — structure
2. `python -m pytest tests` — meaning
3. Grep every `SPEC:` comment and confirm each names a requirement in `SPEC.md`

Step 3 is not automated today. **It should be.** A pair with spare time in Block 7 should
write it — it is the check that keeps code and spec from drifting once the training is
over, and it is about fifteen lines.

## Out of scope for the implementation

- Reading the real UltraVision SDK — the stub has the same interface
- Streaming or chunked conversion for large acquisitions
- Multi-channel and multi-group files
- Any ONDE → UltraVision direction

## Risks

| Risk | Mitigation |
|---|---|
| Silent unit errors | R-01 tests assert exact expected values, not shapes |
| HDF5 reference mechanics eat the session | Reference implementation available for that one function |
| Spec 0.9.0 changes before 1.0 | Checker reads the SSOT, so a spec update re-runs as a diff |
| Conformance mistaken for correctness | Two separate commands, never merged into one |
