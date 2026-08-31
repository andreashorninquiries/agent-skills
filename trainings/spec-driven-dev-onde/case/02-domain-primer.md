# Domain primer — enough UT to specify the mapping

*For participants who are strong developers but new to ultrasonic testing. Fifteen
minutes of reading. Domain experts in the room should skip to the last section, which is
the one they will disagree with.*

---

## The physical picture

A **probe** is pressed against a steel part. It emits a short ultrasonic pulse; the
pulse travels through the material, reflects off anything with a different acoustic
impedance — the far wall, a crack, a lack of fusion in a weld — and comes back. The
probe records the returning pressure as a voltage against time.

That voltage-against-time recording is an **A-scan**. It is the atom of the whole
format. Everything else is context that tells you what an A-scan means.

## The five things an A-scan is useless without

| You need to know | Because otherwise | ONDE holds it in |
|---|---|---|
| When sample 0 was taken, relative to the pulse | Every depth is offset by an unknown constant | `ASCAN_START` |
| How fast samples were taken | You cannot convert sample index to time | `ASCAN_SAMPLE_RATE` |
| How fast sound travels in the part | You cannot convert time to depth | `ONDE_COMPONENT:VELOCITIES` |
| Where the probe was | You cannot place the indication on the part | `ONDE_SPATIAL_TRAJECTORY` |
| Which elements fired, and with what delays | You cannot know which direction you were looking | `ONDE_UT_LAW` |

A converter that copies the A-scan array and loses any one of these has produced a large
file with no information in it. This is worth saying explicitly because it is exactly
the failure an agent produces when told "convert the data": the array survives, the
context does not.

## Phased array in one paragraph

A **phased-array probe** is not one transducer but a row of small ones — 64 in today's
case, at a 0.6 mm pitch. Firing them all at once gives a flat wavefront straight ahead.
Firing them with a small increasing **delay** across the row tilts the wavefront, and
the beam steers. A **focal law** is that list of delays, one per active element. Sweep
the steering angle from 40° to 70° in 1° steps and you get 31 beams — a **sectorial
scan**, the fan-shaped image used to inspect welds.

So per encoder position the instrument records **31 A-scans**, one per beam. Push the
probe along the weld on an encoder, 101 positions, and the acquisition is
`[101, 31, 2000]` — position, beam, sample. That is precisely the ONDE `DATA` layout:
`[N_DF, N_Ascan, N_Time]`.

The probe usually sits on a plastic **wedge**, which refracts the beam into the steel at
an angle. The wedge adds a fixed travel time before the sound ever enters the part. Hold
on to that sentence; it is a trap in Block 7.

## The vocabulary gap

The two systems name the same physical things differently. This is the whole job.

| Physical thing | UltraVision calls it | ONDE calls it |
|---|---|---|
| One steered direction | `Beam` | one entry in `TRANSMIT_LAW` → an `ONDE_UT_LAW` |
| Delay pattern across elements | `ElementDelays_ns` | `ONDE_UT_LAW:DELAY` |
| Which elements are active | `FirstElement` … `LastElement` | `ONDE_UT_LAW:ELEMENT` |
| Probe geometry | `Probe.Pitch_mm`, `ElementQty` | `ONDE_LINEAR_UT_PROBE` |
| The part | `Specimen` | `ONDE_COMPONENT` → `ONDE_PLANE` |
| Where the probe was | `Encoder` position | `ONDE_SPATIAL_TRAJECTORY` |
| Digitiser settings | `Digitizing`, `Digitalization` | `ONDE_ULTRASONIC_SETUP` |
| The recorded array | the acquisition | `ONDE_DATASET_UT_ASCAN:DATA` |

Note the near-collision in the last-but-one row: UltraVision has both a top-level
`Digitizing` block and a per-channel `Digitalization` block, and they hold different
things. An agent reading the config will use whichever it saw first. Only a mapping
table prevents that.

## Five conventions that decide whether your file is right

These are the ones that produce silently wrong output. Four are stated in the ONDE
specification and one is not.

1. **Units are SI, angles are degrees.** UltraVision reports mm, µs, ns, MHz, dB, %.
   ONDE wants m, s, Hz. Angles are the exception and stay in degrees, which is precisely
   why the rule gets misapplied — a rule with an exception is a rule that will be
   applied uniformly by something that does not read footnotes.

2. **Element indices are 0-based in ONDE, 1-based in UltraVision.** `FirstElement: 1`
   becomes `ELEMENT: 0`. Off by one across the whole aperture skews every focal law by
   one pitch. Nothing detects this except a test that knows about it.

3. **Frames are 7 values: `[x, y, z]` then a unit quaternion.** Positions in metres,
   rotation as a quaternion because Euler angles need an ordering convention and
   quaternions do not. **The specification does not state whether the scalar component
   comes first or last.** For an identity rotation — everything in this slice — both
   conventions give the same four numbers, so this cannot bite you today and will bite
   you the first time a probe is skewed. It belongs in `CLARIFY.md`, not in the code.

4. **Amplitudes stay as recorded.** UltraVision stores raw counts and a scale to percent
   of full screen. Do not apply the scale — carry it in an `ONDE_DIMENSION` referenced
   from `AMPLITUDE_DIMENSION`. Converting the data loses the original counts; carrying
   the scale loses nothing.

5. **The wedge delay is already inside `AscanStart_us`.** UltraVision reports it
   separately as `WedgeDelay_ns` *as well*, for display. Add it to `ASCAN_START` and
   every indication moves deeper into the part by the wedge path.

Number 5 is the one your domain experts will argue about, and they should — it is a
statement about a specific version of a specific product, not a law of physics. **That
argument, held for four minutes at 10:50 instead of four days after release, is the
entire return on writing a specification.**
