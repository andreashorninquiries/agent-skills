# Specification — UltraVision S-scan to ONDE UT

*Block 3 artifact. **What and why. Never how.** No file names, no function names, no
library choices — those belong in `PLAN.md`.*

**Status:** worked example. R-01 and R-05 are complete and show the required shape.
The rest are stated tersely on purpose — filling them in properly is the lab.

---

## 1. Purpose

Export one UltraVision phased-array sectorial-scan acquisition as a conformant ONDE UT
file, preserving the raw A-scan data and enough acquisition context that a third-party
analysis tool can position every indication on the part without access to UltraVision.

## 2. Scope

| | In | Out |
|---|---|---|
| Modality | Phased array, sectorial (S-scan) | TFM, TOFD, conventional UT |
| Data | Raw A-scans | C-scan, T-scan, gate results |
| Probe | One linear array on a wedge | Matrix, dual, immersion |
| Specimen | Flat plate | Cylinder, weld geometry, CAD |
| Scan | One-line encoded scan | Raster, free-running, multi-axis |
| Groups | One channel | Multi-group |
| Direction | UltraVision → ONDE | ONDE → UltraVision |

**The orange half of `ModelConfigUTMap` is out of scope.** `FullSettingsData`, `Salvo`,
`Coder`, `Trigger`, `TransducerEmission` and `TransducerReception` describe how the
hardware was driven. ONDE records what was inspected. There is no target for them.

## 3. Input

One UltraVision acquisition via the DAL: a configuration object graph, and a raw A-scan
array of shape `[positions, beams, samples]`, `int16`.

## 4. Output

One `.onde` HDF5 file containing an `ONDE_DATASET_UT_ASCAN` and the object graph needed
to interpret it: setup, geometric setup, component, probe, coupling, trajectory,
ultrasonic setup, phased-array setup, and one focal law per beam.

## 5. Requirements

> **Format.** Each requirement is a claim about the output that can be shown false.
> The *falsifiable by* line becomes a test in `tests/test_acceptance.py`.

### R-01 — SI units, degrees for angles

All lengths, times, frequencies and velocities are written in SI base units (m, s, Hz,
m/s), converted from the UltraVision source units named in `MAPPING.md`. Angles are the
sole exception and are written in degrees, as required by the ONDE specification.

*Why:* the ONDE specification mandates SI. UltraVision reports mm, µs, ns, MHz. HDF5
records no units, so an unconverted value is indistinguishable from a converted one.

*Falsifiable by:* probe frequency reads `5000000.0` not `5.0`; element pitch reads
`0.0006` not `0.6`; focal law delays are of order `1e-6` not `1e3`.

### R-05 — Element numbering is zero-based

`ONDE_UT_LAW:ELEMENT` holds zero-based indices into the probe's element list.
UltraVision's `FirstElement` and `LastElement` are one-based and are decremented on
conversion.

*Why:* UltraVision numbers elements from 1 as the operator sees them. ONDE indexes into
`ONDE_UT_ELEMENTS:FRAME`, which is zero-based like every array in the format. An off-by-one
skews the entire aperture by one pitch and produces a valid file with a systematically
wrong beam direction.

*Falsifiable by:* for a beam with `FirstElement: 1`, the first element index is `0`; no
index is greater than `TOTAL_NUMBER_OF_ELEMENTS - 1`.

### R-02 — Coupling medium
*The wedge is the coupling medium. Which velocities and which angle?* → complete this.

### R-03 — Angles stay in degrees
*The exception to R-01. State it separately so it cannot be lost in a bulk conversion.*

### R-04 — Trajectory from encoder
*One frame per dataframe. Which axis, which origin, what spacing?*

### R-06 — Wave mode
*`SEQUENCE_ANGLE_MODE` is `L` or `T`. What determines it, and is it in the source?*

### R-07 — Frame convention
*7 values: position then quaternion. Position in what units? Quaternion in what order?*
→ **see CLARIFY Q1 before completing this.**

### R-08 — Element geometry
*`SHAPE` and `SIZE` for a rectangular element. Where do the numbers come from?*

### R-09 — Rectification
*UltraVision reports `"None"`. Which ONDE `RECTIFICATION` value is that, and why is it
not a missing value?*

### R-10 — A-scan start time
*Is the wedge delay inside `AscanStart_us` or added to it?*
→ **see CLARIFY Q3. This one is worth arguing about.**

### R-11 — Gain
*Per channel or per beam? Are `Receiver.Gain_dB` and `Beam.Gain_dB` additive?*

### R-12 — Amplitude scaling
*Raw counts or percent of full screen? If raw, how does a reader recover the scale?*

### R-13 — Data layout and fidelity
*Array order, dtype, and what "lossless" means here.*

## 6. Non-goals

- Reproducing an UltraVision setup from the `.onde` file. ONDE stores what was measured,
  not how to measure it again
- Analysis metadata: palettes, views, report layout, operator annotations
- Any ONDE → UltraVision direction
- Performance. Correctness first; the acquisition is 10 MB

## 7. Assumptions

*Every assumption states what breaks if it is wrong. An assumption without a blast radius
is a guess with better formatting.*

| # | Assumption | If wrong |
|---|---|---|
| A1 | Wedge longitudinal velocity is adequate for both entries of `MEDIUM_VELOCITY` | Refraction recomputed by a reader is slightly off |
| A2 | Probe travels along the component x-axis with no skew | Indications are placed on the wrong axis |
| A3 | ONDE 0.9.0 is the target version | Field names may shift at 1.0 |
| A4 | *(add yours)* | |

## 8. Acceptance criteria

1. `python -m onde_check out/weld_scan.onde` → PASS, zero errors, zero warnings
2. `python -m pytest tests` → all green
3. Every requirement R-01…R-13 has at least one test named for it
4. Every `SPEC:` comment in the converter names a requirement that exists in this file
5. `CLARIFY.md` has no unrecorded open question
