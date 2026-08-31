# Clarification log

*Block 4 artifact. Questions the documents do not answer.*

**Facilitator: you play Frédéric. Suggested answers are at the bottom — do not hand this
file out with them attached.**

Every row ends in one of three states. Nothing stays implicit.

| State | Meaning |
|---|---|
| **Answered** | Resolved. A requirement was added or amended in `SPEC.md` |
| **Assumed** | We decided. Recorded in `SPEC.md` §7 with its blast radius |
| **Open** | Still with the customer. Has an owner and a date |

---

## Open questions

### Q1 — Quaternion component order in the 7-value frames

**Asked:** Block 4 · **Owner:** F. Morrow · **State:** Assumed, pending confirmation

The specification defines a frame as 3 position values plus 4 quaternion values, and
points at Wikipedia for the conversion. It does not state whether the scalar component
comes first (`w, x, y, z`) or last (`x, y, z, w`).

*Why it matters:* every probe, element, trajectory and component frame in the file.
*Why it does not matter today:* every rotation in this slice is the identity, where both
conventions give `[1, 0, 0, 0]` and `[0, 0, 0, 1]` respectively — and only the scalar
position differs, which is still visible. It will matter the moment a probe is skewed.

**Assumed:** scalar first, `[w, x, y, z]`, matching the specification's own
quaternion-to-matrix appendix. Recorded as A5. Confirm before any skewed-probe support.

### Q2 — Which ONDE version to target

**Asked:** Block 4 · **Owner:** F. Morrow · **State:** Assumed

The specification is at 0.9.0 and pre-1.0. Fields may be renamed or made optional before
release. Nothing tells us whether the customer expects 0.9.0 or a future 1.0.

**Assumed:** 0.9.0, written into `ONDE:VERSION`. The specification itself instructs
readers to be robust to missing mandatory fields, which suggests churn is expected.

### Q3 — Is the wedge delay inside `AscanStart_us`?

**Asked:** Block 4 · **Owner:** acquisition team · **State:** Answered — see below

UltraVision reports both `Digitizing.AscanStart_us` and, per beam,
`Beam.WedgeDelay_ns`. ONDE's `ASCAN_START` is defined as the time of the first sample.
If the wedge delay is already included in `AscanStart_us` and we add it again, every
indication moves deeper into the part by the full wedge path — about 8.3 µs, which in
steel shear wave is roughly 27 mm. **A 20 mm plate would report every flaw below the
backwall.**

*This is the highest-consequence question of the day, it is invisible to every automated
check, and it cannot be answered from either document.*

### Q4 — `RECTIFICATION` when UltraVision says `"None"`

**Asked:** Block 5 · **Owner:** F. Morrow · **State:** Answered — see below

ONDE requires `RECTIFICATION` and allows `FULL_WAVE`, `RECTIFIED_POSITIVE`,
`RECTIFIED_NEGATIVE` and others. UltraVision reports `Rectification: "None"`, meaning
the unrectified RF signal was stored. `"None"` is not an allowed ONDE value and omitting
the field is not permitted.

### Q5 — Is `Receiver.Gain_dB` additive with `Beam.Gain_dB`?

**Asked:** Block 5 · **Owner:** acquisition team · **State:** Open

ONDE stores one `GAIN` per A-scan. UltraVision has a channel-level receiver gain and a
per-beam gain. Are they summed, or is the beam gain already the total?

*Blast radius:* every amplitude-based sizing decision in downstream analysis. **Do not
close this one by guessing — it is a legitimate thing to ship as open and documented.**

### Q6 — No reference file to validate against

**Asked:** Block 1 · **Owner:** F. Morrow · **State:** Open

No `.onde` file from another vendor was supplied. Our converter is checked against the
specification and our own reading of it — a self-consistent reading can still be a wrong
one. Request a reference file from any ONDE-writing vendor before release.

---

## Dropped source fields

*Constitution rule 3: unknown source fields are dropped, not approximated, and listed.*

| Source field | Why dropped |
|---|---|
| `UltrasoundSetup.CycleVideoMode` | Display setting. ONDE stores no analysis metadata |
| `UltrasoundSetup.PaceOutDelays` | Instrument driving. No ONDE target |
| `Channels[].ChannelSettings.Averaging` | No ONDE field in 0.9.0. **Affects signal-to-noise — candidate for a future issue against the spec** |
| `Channels[].Gates[]` | Out of scope for the A-scan slice. Maps to `ONDE_UT_GATE` in a later slice |
| `Scan.Encoder.Resolution_steps_per_mm` | Already applied by the DAL; positions arrive in mm |

---

<details>
<summary><b>Facilitator only — Frédéric's answers</b></summary>

**Q1 (quaternions).** *"Good catch, and I don't know. The spec working group used the
Wikipedia convention so I'd bet on scalar-first, but I'll raise it as an issue against
the format. Document your assumption and carry on — you can't test it with an identity
rotation anyway."* Model the right behaviour: an open question does not block work it
cannot affect.

**Q2 (version).** *"Target 0.9.0 and write the version into the file. That's what the
version attribute is for."*

**Q3 (wedge delay).** *"It's already in there. `AscanStart_us` is the digitiser start
time referenced to the pulse — the wedge delay is reported separately so the operator
can see it on screen, but it's not additive. Add it twice and everything lands under the
backwall."* **Deliver this answer to the whole room, not just the pair that asked.** It is
the day's best example of knowledge that exists only in a person.

**Q4 (rectification).** *"`None` means we kept the RF signal, so that's `FULL_WAVE` in
ONDE terms — the full waveform, positive and negative. It reads like a mismatch because
the two products use 'full wave' to mean different halves of the same idea."*

**Q5 (gain).** *"Honestly I'd have to check with the acquisition team, and they're in
Québec City. Ship it documented and I'll come back to you."* **Say this one flatly.**
Participants expect every question to get an answer; the realistic and more useful lesson
is that some do not, and the work continues anyway.

**Q6 (reference file).** *"Fair. I'll ask around — CIVA or one of the working group
members may have one. Don't wait on it."*

</details>
