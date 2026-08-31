# Starter kit

Everything runnable. Set this up **before** the session — a pair installing h5py at 09:20
loses the first lab.

## Setup

```bash
python -m venv .venv && source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements.txt
./get_onde_spec.sh          # clones COFREND/ONDE-format into .onde-spec/
python make_fixture.py      # generates data/weld_scan.uvdata (~10 MB)
```

Verify — this must print a usage message, not a traceback:

```bash
python -m onde_check --help
```

No network at the venue? Bring `.onde-spec/` and `data/` on a USB stick, or set
`ONDE_SPEC_DIR` to a checkout anywhere on disk.

## What is here

| Path | What it is |
|---|---|
| `uvdata_stub/` | Stand-in for the UltraVision SDK and Data Access Library. Same object graph, same names, same units as the real thing |
| `make_fixture.py` | Generates the acquisition: 101 encoder positions × 31 beams × 2000 samples |
| `onde_check/` | Conformance checker. Parses the ONDE class definitions and validates a `.onde` file against them |
| `tests/` | Acceptance tests, one per specification requirement |
| `data/`, `out/` | Generated. Both gitignored |

## The acquisition

A sectorial scan of a weld in a 20 mm carbon steel plate:

- 5 MHz, 64-element linear array at 0.6 mm pitch, on a 36.1° wedge
- 31 beams, 40° to 70° in 1° steps, 32-element aperture
- Encoded line scan, 0 to 100 mm in 1 mm steps
- 100 MHz digitiser, 2000 samples per A-scan, `int16`
- Contains an interface echo, a backwall echo, and one flaw around position 45

Deterministic — every pair converts byte-identical input, so acceptance tests can assert
exact numbers and two pairs can diff their output.

## The two commands, and why they stay separate

```bash
python -m onde_check out/weld_scan.onde     # structure
python -m pytest tests -q                    # meaning
```

`onde_check` validates against `class_definitions/` — the published Single Source of
Truth, parsed rather than restated, so it is exactly as current as the specification.
It tells you the file is well-formed ONDE.

It cannot tell you the file is right. **HDF5 stores no units**, so a probe pitch of `0.6`
and a pitch of `0.0006` are equally valid files and only one of them is a probe. That is
what `tests/` is for, and those tests exist only because someone wrote a specification.

You can watch the difference:

```bash
python ../solution/make_naive_demo.py
python -m onde_check out/naive.onde
#   PASS: 41 ONDE groups checked, 0 error(s), 0 warning(s)
ONDE_OUT=$PWD/out/naive.onde python -m pytest tests -q
#   7 failed, 11 passed
```

## Using the stub

```python
from uvdata_stub import read

uv = read("data/weld_scan.uvdata")
uv.config["Probe"]["Pitch_mm"]     # 0.6   <- millimetres
uv.beams[0]["FirstElement"]        # 1     <- one-based
uv.ascans.shape                    # (101, 31, 2000)
```

The unit-bearing key names and the one-based numbering are deliberate: they are what the
real DAL gives you, and they are where the conversion errors come from.

## Pointing the checker at a different spec

```bash
export ONDE_SPEC_DIR=/path/to/ONDE-format/class_definitions
python -m onde_check out/weld_scan.onde
```

Useful for checking a file against a different ONDE version — the checker follows
whichever SSOT you give it.
