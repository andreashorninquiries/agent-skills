# Field mapping — UltraVision to ONDE

*Block 5 artifact, and the one that would survive contact with a real project unchanged.
One row per ONDE field.*

## Rules

1. **Every mandatory ONDE field in scope gets a row**, including fields with no source.
   "No source — omitted" and "no source — assumed" are both findings worth recording.
2. **The confidence column is mandatory.** A table that is all `high` has not been
   thought about. Low-confidence rows are where review effort and clarification go.
3. **Every row cites the requirement that justifies its transform.** A transform with no
   requirement means either a missing requirement, or a decision nobody made.

Confidence: **high** = stated in a document · **med** = inferred, defensible ·
**low** = decided by us, could be wrong, blast radius recorded.

---

## Root

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `ONDE:FILETYPE` | — | literal `"ONDE_UT"` | — | high |
| `ONDE:VERSION` | — | literal `"0.9.0"` | Q2 | med |

## `ONDE_COMPONENT` / `ONDE_PLANE`

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `VELOCITIES` | `Specimen.VelocityLongitudinal_m_s`, `VelocityTransverse_m_s` | `[L, T]`, already SI | R-01 | high |
| `DENSITY` | `Specimen.Density_kg_m3` | direct | — | high |
| `PLATE_DIMENSIONS` | `Specimen.Length_mm`, `Width_mm`, `Thickness_mm` | × 1e-3 | R-01 | high |
| `COMPONENT_FRAME` | — | identity frame at origin | R-07, A2 | med |
| `ONDE:LABEL` | `Specimen.Material` | direct | — | high |

## `ONDE_UT_COUPLING`

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `MEDIUM_VELOCITY` | `Wedge.Velocity_m_s` | both entries take the wedge L velocity | R-02, A1 | **low** |
| `INCIDENCE_ANGLE` | `Wedge.Angle_deg` | direct, **stays in degrees** | R-03 | high |

> **Low-confidence note.** ONDE wants `[L, T]` velocities for the coupling medium.
> UltraVision reports one wedge velocity. Rexolite propagates shear poorly and the
> longitudinal value is the one that matters for refraction, so both entries take it. A
> reader recomputing refraction from the T entry gets a wrong angle. **Flagged for
> Frédéric.**

## `ONDE_LINEAR_UT_PROBE` (+ `ONDE_UT_ELEMENTS`)

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `FREQUENCY` | `Probe.Frequency_MHz` | × 1e6 | R-01 | high |
| `BANDWIDTH` | `Probe.Bandwidth_pct`, `Frequency_MHz` | pct/100 × f, → Hz | R-01 | med |
| `COUPLING` | — | reference to the coupling group | — | high |
| `TOTAL_NUMBER_OF_ELEMENTS` | `Probe.ElementQty` | direct | — | high |
| `ELEMENT_DIM_MAJOR` | `Probe.ElementWidth_mm` | × 1e-3 | R-01 | high |
| `ELEMENT_DIM_MINOR` | `Probe.Elevation_mm` | × 1e-3 | R-01 | high |
| `ELEMENT_PITCH_DIM_MAJOR` | `Probe.Pitch_mm` | × 1e-3 | R-01 | high |
| `ONDE_UT_ELEMENTS:FRAME` | `Probe.Pitch_mm`, `ElementQty` | element *i* at `x = i × pitch`, identity rotation | R-07, R-08 | med |
| `ONDE_UT_ELEMENTS:SHAPE` | — | `1` = rectangular for all | R-08 | med |
| `ONDE_UT_ELEMENTS:SIZE` | `ElementWidth_mm`, `Elevation_mm` | `[w, h, 0, 0, 0, 0]` × 1e-3 | R-08 | med |

## `ONDE_SPATIAL_TRAJECTORY`

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `TRAJECTORY` | `Scan.Encoder.Start_mm`, `Step_mm`, and the dataframe count | one frame per dataframe, `x = (start + i·step) × 1e-3` | R-01, R-04, A2 | med |

> The encoder gives a scalar position along one axis. ONDE wants a full 6-DOF frame per
> position. Mapping the scan axis to component **x** with identity rotation is assumption
> A2 — correct for this fixture, wrong the moment a scanner has a skew angle.

## `ONDE_GEOMETRIC_SETUP`

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `COMPONENT` | — | reference | — | high |
| `PROBE_LIST` | — | one reference | — | high |
| `ACQUISITION_TRAJECTORY` | — | one reference, aligned with `PROBE_LIST` | — | high |
| `PROBE_COORDINATE_FRAME` | `Wedge.OffsetFirstElement_mm`, `HeightFirstElement_mm` | × 1e-3 into a frame | R-01, R-07 | **low** |

> **Low-confidence note.** The wedge places the first element above and behind the exit
> point. UltraVision gives two offsets; ONDE wants a full frame. Which axes those offsets
> lie along is a wedge-geometry convention, not a documented mapping.

## `ONDE_UT_LAW` — one per beam

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `PROBE` | — | one reference per active element | — | high |
| `ELEMENT` | `Beam.FirstElement`, `ApertureSize` | **− 1 for zero-basing**, then a range | R-05 | high |
| `DELAY` | `Beam.ElementDelays_ns` | × 1e-9 | R-01 | high |
| `PROPAGATION_LINE` | — | omitted, optional | — | high |

## `ONDE_PHASED_ARRAY_SETUP`

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `EMITTER_PROBE` / `RECEIVING_PROBE` | — | same probe, pulse-echo | — | high |
| `SEQUENCE_ANGLE_MODE` | — | `"T"` — shear-wave wedge inspection | R-06 | **low** |

> **Low-confidence note.** Nothing in the configuration states the wave mode. It is
> inferred from a 36.1° wedge, which is a shear-wave angle for steel. Correct here, and
> a guess. **A named requirement makes it a reviewable guess instead of a silent one.**

## `ONDE_ULTRASONIC_SETUP`

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `RECTIFICATION` | `ChannelSettings.Rectification` = `"None"` | → `"FULL_WAVE"` | R-09, Q4 | med |
| `ASCAN_SAMPLE_RATE` | `Digitizing.SamplingFrequency_MHz` | × 1e6 | R-01 | high |
| `ASCAN_START` | `Digitizing.AscanStart_us` | × 1e-6. **Wedge delay NOT added** | R-10, Q3 | **low → high once answered** |
| `GAIN` | `Receiver.Gain_dB` + `Beam.Gain_dB` | sum, per beam, dB | R-11, Q5 | **low** |
| `TRANSMIT_LAW` | the beam list | one law reference per beam, in beam order | R-13 | high |
| `RECEIVE_LAW` | the beam list | same laws, pulse-echo | — | med |
| `PHASED_ARRAY_SETUP` | — | reference | — | high |
| `ONDE:LABEL` | `UltrasoundSetup.Name` | direct | — | high |

## `ONDE_DIMENSION` (amplitude)

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `COORDINATE` | — | `"AMPLITUDE"` | R-12 | med |
| `UNITS` | `Digitizing.AmplitudeUnit` | `"PERCENT"` | R-12 | med |
| `SCALE` | `Digitizing.AmplitudeScale_pct_per_count` | direct | R-12 | high |
| `OFFSET` | `Digitizing.AmplitudeOffset_pct` | direct | R-12 | high |

## `ONDE_DATASET_UT_ASCAN`

| ONDE target | Source | Transform | Req | Conf |
|---|---|---|---|---|
| `DATA` | the A-scan array | copied unmodified, `[N_DF, N_Ascan, N_Time]`, gzip-3 | R-13 | high |
| `SETUP` | — | reference | — | high |
| `AMPLITUDE_DIMENSION` | — | reference | R-12 | high |
| `OPERATOR` | `Operator` | direct | — | high |
| `DATE_AND_TIME` | `AcquisitionDate` | direct, ISO 8601 | — | med |

---

## Summary

| | Count |
|---|---|
| Rows | 47 |
| High confidence | 30 |
| Medium | 12 |
| **Low — needs review or an answer** | **5** |

**Those five rows are the deliverable.** They are what a reviewer should spend their time
on, what `CLARIFY.md` chases, and what you would quote if asked how long the ET/Magnifi
version will take. The other forty-two are typing.
