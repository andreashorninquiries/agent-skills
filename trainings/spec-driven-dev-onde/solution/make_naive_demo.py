#!/usr/bin/env python3
"""Build the "silent spec" demo --- FACILITATOR COPY.

Derives a second converter from convert.py by undoing exactly the decisions
that the specification pins down: unit conversion, element numbering, and the
wedge delay. This is what an agent writes when the spec does not mention them,
and it is not a strawman --- every one of these is a defensible reading of the
source data on its own.

Run it before Block 8 to have both files ready:

    python solution/make_naive_demo.py
    python -m onde_check out/naive.onde        # PASS, zero errors
    ONDE_OUT=out/naive.onde python -m pytest tests   # 7 failures

The point of the demo: structural conformance and correctness are different
questions, and only one of them has a checker you can download.
"""

from __future__ import annotations

import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
KIT = os.path.join(ROOT, "starter-kit")

# (what the spec requires, what the agent writes when the spec is silent)
UNDO = [
    ('specimen["Length_mm"] * MM', 'specimen["Length_mm"]'),
    ('specimen["Width_mm"] * MM', 'specimen["Width_mm"]'),
    ('specimen["Thickness_mm"] * MM', 'specimen["Thickness_mm"]'),
    ('probe_cfg["Frequency_MHz"] * MHZ', 'probe_cfg["Frequency_MHz"]'),
    ('probe_cfg["Pitch_mm"] * MM', 'probe_cfg["Pitch_mm"]'),
    ('digitizing["SamplingFrequency_MHz"] * MHZ', 'digitizing["SamplingFrequency_MHz"]'),
    ('digitizing["AscanStart_us"] * US', 'digitizing["AscanStart_us"]'),
    ('np.array(beam["ElementDelays_ns"], dtype="f8") * NS',
     'np.array(beam["ElementDelays_ns"], dtype="f8")'),
    ('first = int(beam["FirstElement"]) - 1', 'first = int(beam["FirstElement"])'),
]


def main() -> int:
    source = open(os.path.join(HERE, "convert.py"), encoding="utf-8").read()
    for correct, naive in UNDO:
        if correct not in source:
            print(f"pattern not found, convert.py has drifted: {correct}", file=sys.stderr)
            return 2
        source = source.replace(correct, naive)

    target = os.path.join(HERE, "_naive_convert.py")
    with open(target, "w", encoding="utf-8") as handle:
        handle.write(source)

    out = os.path.join(KIT, "out", "naive.onde")
    env = dict(os.environ, PYTHONPATH=KIT)
    subprocess.run(
        [sys.executable, target, os.path.join(KIT, "data", "weld_scan.uvdata"), out],
        check=True,
        env=env,
    )
    print(f"\n{len(UNDO)} spec decisions undone. Now run, from starter-kit/:")
    print("  python -m onde_check out/naive.onde")
    print("  ONDE_OUT=$PWD/out/naive.onde python -m pytest tests -q")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
