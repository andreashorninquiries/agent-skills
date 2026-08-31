"""Read a .uvdata acquisition produced by make_fixture.py.

The real UltraVision DAL hands you an object graph. Here the same graph
arrives as a plain dict so that no proprietary binary is needed, but the
field names, the units baked into those names, and the array layout all
match what the SDK gives you.
"""

from __future__ import annotations

import io
import json
import zipfile
from dataclasses import dataclass
from typing import Any

import numpy as np


@dataclass
class UvAcquisition:
    """One UltraVision acquisition: setup tree plus the raw A-scans."""

    config: dict[str, Any]
    ascans: np.ndarray  # int16, [n_positions, n_beams, n_samples]

    @property
    def channel(self) -> dict[str, Any]:
        """The single UT channel. The slice covers one channel only."""
        return self.config["Channels"][0]

    @property
    def beams(self) -> list[dict[str, Any]]:
        return self.channel["Beams"]

    def __repr__(self) -> str:  # pragma: no cover - convenience only
        n_pos, n_beams, n_samples = self.ascans.shape
        return (
            f"<UvAcquisition {self.config['FormatVersion']} "
            f"positions={n_pos} beams={n_beams} samples={n_samples}>"
        )


def read(path: str) -> UvAcquisition:
    """Open a .uvdata file and return its configuration and A-scan data."""
    with zipfile.ZipFile(path) as z:
        config = json.loads(z.read("config.json").decode("utf-8"))
        with io.BytesIO(z.read("ascans.npy")) as buf:
            ascans = np.load(buf)
    return UvAcquisition(config=config, ascans=ascans)
