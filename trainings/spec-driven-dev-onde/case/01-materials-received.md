# The materials, and what each one is actually for

The case documents arrived the way case documents always arrive: as an email with
attachments, no index, and no statement of which document answers which question.

> "You should have received a message from me through WeTransfer. We will go forward
> with an exercise to convert an UltraVision Data File to the ONDE open data file
> format. Added description of the onde file format, Ultravision SDK and data access
> library informations. Added some extra information on software architecture and
> configuration model. That means we'll start with the UT group. In parallel I will try
> to see if we could adapt the exercise for ET (Magnifi data format to ONDE). Both
> Magnify and UltraVision share the same core architecture."
>
> — Frédéric Morrow, Director Software Engineering, Eddyfi Technologies

Sorting that pile is the first act of spec-driven development, and it is the reason
Block 1 exists. Below is the sorted version.

---

## 1. The ONDE format specification — *the target*

`COFREND/ONDE-format` on GitHub. Fetch it with `starter-kit/get_onde_spec.sh`.

| Path | What it is | How you use it today |
|---|---|---|
| `class_definitions/*.yaml` | **The Single Source of Truth.** 40 classes, each with fields, types, required/optional, allowed values, dimensions | Read directly. The conformance checker parses these files, so they are executable, not prose |
| `specification/overview.md` | Concepts, conventions, frames, quaternions, units | Read the units section and the frames section. Skim the rest |
| `specification/data_model.md` | How classes become HDF5 groups, attributes, references | Read once, carefully. It defines the naming rules you must obey |
| `tools/validate_schema.py` | Validates the spec against itself | Not needed today |

Three facts from these documents do more work than anything else:

- **Group names are free.** A group means what its `ONDE:TYPE` attribute says it means,
  not what it is called. `/probe`, `/my_probe` and `/g0007` are equally valid. Your code
  and your tests must look objects up by class, never by path.
- **Everything is SI — except angles, which are degrees.** Metres, seconds, hertz,
  kilograms. This single rule is responsible for most of the failures you will see today.
- **Relations are HDF5 object references.** A dataset points at its setup; a setup points
  at its geometry and its ultrasonic parameters; a focal law points at a probe. The file
  is a graph, not a tree.

## 2. The UltraVision SDK and Data Access Library — *the source*

At the real engagement this is the licensed SDK. In this kit it is `uvdata_stub/`, which
returns the same shape of object graph with the same names and the same units, so that
nothing about the mapping problem is softened.

The configuration model is the `ModelConfigUTMap` diagram from the deck:

- **Blue — the UT domain model.** `Ultrasound Setup` owns `Channels`; a channel owns
  `Beam`, `ChannelSettings`, `Pulser`, `Receiver`, `Digitalization`, `ProbeUsage`,
  `Gate`, `General Output`. Separately, `Mechanical Manager` owns `Encoder` and
  `Sequence`. **Nearly everything you map comes from here.**
- **Orange — the legacy and instrument-facing side.** `FullSettingsData`, `Salvo`,
  `Coder`, `Trigger`, `TransducerEmission`, `TransducerReception`. These describe how
  the hardware was driven, not what was inspected. **ONDE is a data format, not a setup
  format — most of the orange boxes have no ONDE equivalent and should be dropped.**

Deciding that the orange half is out of scope is a specification decision worth roughly
an hour of implementation time. Teams that never make it explicitly spend that hour
mapping `Salvo` fields into a format that has nowhere to put them.

## 3. The software architecture — *the context*

The `DataServerFlowSchema` diagram:

```
Instrument ──USB/Ethernet──▶ UT Core ──Ethernet──▶ Client Application
  HW SND FIFO                RCV FIFO                Client RCV FIFO
                                │
                                ▼
                               DAL ──▶ Data Server ──▶ SND FIFO
                                │  └──▶ other consumers (views)
                                ▼
                            DISK FIFO ──▶ HDD/SSD
```

Read this for one thing only: **where the converter sits.** It reads from the DAL, the
same place the Data Server and the views read from. It is another consumer of an
existing stream, not a new path through the pipeline.

That is a scoping fact, and scoping facts belong in the constitution, not the spec. It
tells you the converter does not touch acquisition, does not need to be real-time, and
must not assume it is the only reader of the data.

## 4. The Magnifi remark — *the reason any of this pays off*

Frédéric's aside that ET/Magnifi shares the same core architecture, and that the
exercise may be adapted to it, is not small talk. It is the business case for writing a
specification at all.

If the deliverable is code, a second modality means a second project. If the deliverable
is a specification with a mapping table, a second modality means forking one document
and keeping the constitution, the plan structure, the test harness and the review
checklist intact.

You will test that claim yourselves in Block 9, when the Magnifi request arrives with
15 minutes left on the clock.

---

## What was *not* sent, and why that matters

An honest inventory includes the gaps. Everything below is missing from the materials,
and every one of them is a decision someone has to make today:

- No worked example `.onde` file from another vendor to compare against
- No statement of which ONDE version to target (the spec is at 0.9.0 and pre-1.0)
- No UltraVision field dictionary — units are inferred from key names such as `Pitch_mm`
- No convention for the quaternion component order in the 7-value frames
- No guidance on whether the wedge delay is inside or outside `AscanStart_us`
- No test data with a known, independently measured answer

Half of these end up in `CLARIFY.md` as questions for Frédéric. The other half get
resolved as documented assumptions, because a training that stops for four days waiting
on email teaches nothing.

**Knowing which half is which is the skill.**
