# Reference implementation — facilitator notes

**Do not hand this directory out before Block 8.** A pair that reads `convert.py` in
Block 7 gets working code and misses the point of the day.

## The one exception

If a pair burns more than ten minutes on h5py mechanics — object reference dtypes, UTF-8
string attributes, chunking — show them the single function they are stuck on.

HDF5 friction is not what is being taught, and trading it away for the lesson is a good
trade every time. Say that out loud when you do it, so the room understands the
distinction between the exercise and its packaging.

## What the `SPEC:` comments are for

Every non-obvious line in `convert.py` carries a comment naming the requirement that
justifies it. Thirteen requirements, thirteen tags. **A line with no tag means the spec
was silent and the code is guessing** — which is exactly the review discipline
participants are asked to apply to their own output in Block 7.

Use the reference as the worked example of that discipline, not as an answer key.

## The nine decisions in `make_naive_demo.py`

The demo undoes exactly nine things: six unit conversions, the zero-basing of element
indices, the wedge-delay decision, and the sample-rate conversion.

**None of them is a strawman.** Every one is a defensible reading of the source data
taken on its own:

- `Pitch_mm` is a number in a config file. Copying it is not obviously wrong until you
  know ONDE mandates SI.
- `FirstElement: 1` copied to `ELEMENT: 1` is only wrong if you know ONDE indexes from 0.
- Adding `WedgeDelay_ns` to `AscanStart_us` is what a careful reader does when they see
  two delay fields and no statement of how they relate. It is *more* thorough than
  ignoring it, and it is wrong.

That last one matters for the framing. **The naive converter is not lazy — it is
conscientious and uninformed.** Present it that way. Participants who think the demo
depends on a sloppy agent will conclude a better model solves this, and that conclusion
is the one thing the day needs to prevent.

## Result to expect

```
python -m onde_check out/naive.onde
#   PASS: 41 ONDE groups checked, 0 error(s), 0 warning(s)

ONDE_OUT=$PWD/out/naive.onde python -m pytest tests -q
#   7 failed, 11 passed
```

The eleven that still pass are the ones checking structure, references and data fidelity
— everything that does not depend on a unit or an index. **Point that out.** The
converter got the hard-looking parts right and the trivial-looking parts wrong, which is
the characteristic failure shape of agent-written code.

## Rehearse it

Run both flows the evening before. Block 8 is the pivot of the day and it is the one
demo that must not be improvised.
