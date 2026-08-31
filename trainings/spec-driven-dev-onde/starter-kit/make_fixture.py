#!/usr/bin/env python3
"""Generate the training fixture: one UltraVision sectorial-scan acquisition.

    python make_fixture.py            # writes data/weld_scan.uvdata

The acquisition is a 40-70 degree S-scan from a 5 MHz 64-element linear array
on a 36.1 degree wedge, encoded along a 100 mm line over a 20 mm steel plate.
It is small (a few MB) and fully deterministic, so every pair in the room
converts byte-identical input and acceptance tests can assert exact numbers.
"""

from __future__ import annotations

import io
import json
import os
import zipfile

import numpy as np

N_ELEMENTS = 64
APERTURE = 32
PITCH_MM = 0.6
ANGLES_DEG = list(range(40, 71))          # 31 beams, 1 degree apart
SCAN_START_MM, SCAN_STOP_MM, SCAN_STEP_MM = 0.0, 100.0, 1.0
SAMPLING_MHZ = 100.0
N_SAMPLES = 2000                          # 20 us range at 100 MHz
WEDGE_DELAY_NS = 8300.0                   # one-way wedge path, in nanoseconds


def _element_delays_ns(angle_deg: float) -> list[float]:
    """Refracted-angle delay law across the active aperture, in nanoseconds.

    Deliberately simplified --- the training is not about focal law physics.
    What matters is that delays come out of the SDK in NANOSECONDS and that
    only APERTURE of the N_ELEMENTS elements are active for a given beam.
    """
    wedge_velocity_m_s = 2330.0
    incident = np.deg2rad(angle_deg) * 0.62  # stand-in for Snell refraction
    step_ns = PITCH_MM * 1e-3 * np.sin(incident) / wedge_velocity_m_s * 1e9
    delays = [round(i * step_ns, 3) for i in range(APERTURE)]
    offset = min(delays)
    return [round(d - offset, 3) for d in delays]


def build_config() -> dict:
    beams = []
    for index, angle in enumerate(ANGLES_DEG):
        first_element = 1 + (index % (N_ELEMENTS - APERTURE + 1))  # 1-BASED
        beams.append(
            {
                "Index": index,
                "Angle_deg": float(angle),
                "Gain_dB": round(40.0 + 0.1 * index, 2),
                "WedgeDelay_ns": WEDGE_DELAY_NS,
                "BeamDelay_ns": 0.0,
                "FirstElement": first_element,
                "LastElement": first_element + APERTURE - 1,
                "ApertureSize": APERTURE,
                "ElementDelays_ns": _element_delays_ns(float(angle)),
                "SkewAngle_deg": 0.0,
            }
        )

    return {
        "FormatVersion": "UltraVision 3.10R2",
        "AcquisitionDate": "2026-03-11T08:42:17",
        "Operator": "F. Morrow",
        "UltrasoundSetup": {
            "Name": "Weld_V_20mm_SScan",
            "AmplitudeRangePercent": 200.0,
            "AcquisitionRate_Hz": 600.0,
            "CycleVideoMode": "Continuous",
            "PaceOutDelays": False,
        },
        "Probe": {
            "Model": "5L64-A2",
            "SerialNumber": "A2-114309",
            "Manufacturer": "Eddyfi Technologies",
            "Frequency_MHz": 5.0,
            "Bandwidth_pct": 65.0,
            "ElementQty": N_ELEMENTS,
            "Pitch_mm": PITCH_MM,
            "ElementWidth_mm": 0.5,
            "Elevation_mm": 10.0,
        },
        "Wedge": {
            "Model": "SA2-N55S",
            "Angle_deg": 36.1,
            "Velocity_m_s": 2330.0,
            "HeightFirstElement_mm": 9.4,
            "OffsetFirstElement_mm": 3.2,
        },
        "Specimen": {
            "Type": "Plate",
            "Thickness_mm": 20.0,
            "Length_mm": 300.0,
            "Width_mm": 150.0,
            "Material": "Carbon steel",
            "VelocityLongitudinal_m_s": 5890.0,
            "VelocityTransverse_m_s": 3240.0,
            "Density_kg_m3": 7850.0,
        },
        "Channels": [
            {
                "Name": "PA-1",
                "IsLinear": True,
                "SynchroMode": "Internal",
                "DigitizingFrequency_MHz": SAMPLING_MHZ,
                "SampleBits": 12,
                "Compression": 1,
                "CaptureMode": "Ascan",
                "ChannelSettings": {
                    "Averaging": 1,
                    "Rectification": "None",
                    "InputFilterPA_MHz": [2.0, 10.0],
                    "PulseWidth_ns": 100.0,
                    "Voltage_V": 80.0,
                    "Recurrence_us": 1666.0,
                },
                "Pulser": {"Frequency_MHz": 5.0, "PulseWidth_ns": 100.0, "Voltage_V": 80.0},
                "Receiver": {"Gain_dB": 40.0, "Frequency_MHz": 5.0},
                "Digitalization": {"Gain_dB": 0.0, "Rectification": "None", "LogLin": "Linear"},
                "Gates": [
                    {
                        "Name": "I",
                        "Start_us": 8.30,
                        "Width_us": 2.00,
                        "Threshold_pct": 20.0,
                        "Detection": "Peak",
                        "Polarity": "Absolute",
                    },
                    {
                        "Name": "A",
                        "Start_us": 10.30,
                        "Width_us": 9.00,
                        "Threshold_pct": 15.0,
                        "Detection": "FirstFlank",
                        "Polarity": "Absolute",
                    },
                ],
                "Beams": beams,
            }
        ],
        "Digitizing": {
            "SamplingFrequency_MHz": SAMPLING_MHZ,
            "AscanStart_us": 8.30,
            "AscanRange_us": N_SAMPLES / SAMPLING_MHZ,
            "NbSamples": N_SAMPLES,
            "AmplitudeUnit": "PercentFullScreen",
            "AmplitudeScale_pct_per_count": round(100.0 / 32767.0, 12),
            "AmplitudeOffset_pct": 0.0,
        },
        "Scan": {
            "Type": "OneLineScan",
            "Encoder": {
                "Name": "Enc1",
                "Type": "Quadrature",
                "Resolution_steps_per_mm": 10.0,
                "Inverted": False,
                "Start_mm": SCAN_START_MM,
                "Stop_mm": SCAN_STOP_MM,
                "Step_mm": SCAN_STEP_MM,
                "Axis": "Scan",
            },
        },
    }


def build_ascans(n_positions: int, n_beams: int) -> np.ndarray:
    """Synthetic but plausible A-scans: interface echo, backwall, one flaw."""
    rng = np.random.default_rng(20260311)
    t = np.arange(N_SAMPLES)
    data = np.zeros((n_positions, n_beams, N_SAMPLES), dtype=np.int16)

    def echo(centre: float, amplitude: float) -> np.ndarray:
        envelope = np.exp(-0.5 * ((t - centre) / 12.0) ** 2)
        return amplitude * envelope * np.sin(2 * np.pi * 5.0 / SAMPLING_MHZ * (t - centre))

    for p in range(n_positions):
        for b in range(n_beams):
            trace = echo(60.0, 26000.0)                      # interface
            trace += echo(1180.0 - 4.0 * b, 14000.0)         # backwall
            if 38 <= p <= 52 and 8 <= b <= 16:               # the flaw
                trace += echo(690.0 - 3.0 * b, 19000.0 - 300.0 * abs(45 - p))
            trace += rng.normal(0.0, 240.0, N_SAMPLES)
            data[p, b] = np.clip(trace, -32768, 32767).astype(np.int16)
    return data


def main() -> None:
    here = os.path.dirname(os.path.abspath(__file__))
    out_dir = os.path.join(here, "data")
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "weld_scan.uvdata")

    config = build_config()
    n_positions = int(round((SCAN_STOP_MM - SCAN_START_MM) / SCAN_STEP_MM)) + 1
    ascans = build_ascans(n_positions, len(ANGLES_DEG))

    buf = io.BytesIO()
    np.save(buf, ascans, allow_pickle=False)
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("config.json", json.dumps(config, indent=2))
        z.writestr("ascans.npy", buf.getvalue())

    size_mb = os.path.getsize(out_path) / 1e6
    print(f"wrote {out_path} ({size_mb:.1f} MB)")
    print(f"  positions={n_positions} beams={len(ANGLES_DEG)} samples={N_SAMPLES}")


if __name__ == "__main__":
    main()
