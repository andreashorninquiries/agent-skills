#!/usr/bin/env python3
"""Reference implementation --- FACILITATOR COPY. Do not hand this out.

Converts one UltraVision sectorial-scan acquisition into a conformant ONDE UT
file, covering the vertical slice defined in artifacts/SPEC.md.

Every decision that the specification leaves open, or that UltraVision and
ONDE disagree about, is marked with a `SPEC:` comment naming the requirement
it implements. Those comments are the whole point: if a line has no `SPEC:`
tag, the spec is silent and the code is guessing.

    python solution/convert.py starter-kit/data/weld_scan.uvdata out/weld_scan.onde
"""

from __future__ import annotations

import argparse
import os
import sys

import h5py
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "starter-kit"))

from uvdata_stub import UvAcquisition, read  # noqa: E402

ONDE_VERSION = "0.9.0"
IDENTITY_QUATERNION = (1.0, 0.0, 0.0, 0.0)  # SPEC: R-07, (w, x, y, z), scalar first

MM = 1e-3
US = 1e-6
NS = 1e-9
MHZ = 1e6


def _str_attr(target, name: str, value: str) -> None:
    target.attrs.create(name, value, dtype=h5py.string_dtype("utf-8"))


def _type(group: h5py.Group, *chain: str) -> None:
    """Write the ONDE:TYPE inheritance chain, base class first."""
    group.attrs.create("ONDE:TYPE", list(chain), dtype=h5py.string_dtype("utf-8"))


def _frame(x: float, y: float, z: float) -> list[float]:
    """A 7-value frame: position in metres, then a unit quaternion."""
    return [x, y, z, *IDENTITY_QUATERNION]


def write_onde(uv: UvAcquisition, out_path: str) -> None:
    config = uv.config
    probe_cfg = config["Probe"]
    wedge_cfg = config["Wedge"]
    specimen = config["Specimen"]
    digitizing = config["Digitizing"]
    encoder = config["Scan"]["Encoder"]
    channel = uv.channel
    beams = uv.beams

    n_positions, n_beams, n_samples = uv.ascans.shape
    n_elements = int(probe_cfg["ElementQty"])

    os.makedirs(os.path.dirname(os.path.abspath(out_path)) or ".", exist_ok=True)
    with h5py.File(out_path, "w") as f:
        _str_attr(f, "ONDE:FILETYPE", "ONDE_UT")
        _str_attr(f, "ONDE:VERSION", ONDE_VERSION)

        # --- component -------------------------------------------------
        component = f.create_group("component")
        _type(component, "ONDE_COMPONENT", "ONDE_PLANE")
        _str_attr(component, "ONDE:LABEL", specimen["Material"])
        # SPEC: R-01, all lengths and velocities in SI; VELOCITIES is [L, T].
        component.attrs["ONDE_COMPONENT:VELOCITIES"] = np.array(
            [specimen["VelocityLongitudinal_m_s"], specimen["VelocityTransverse_m_s"]],
            dtype="f8",
        )
        component.attrs["ONDE_COMPONENT:DENSITY"] = float(specimen["Density_kg_m3"])
        # SPEC: R-01, millimetres out of UltraVision become metres in ONDE.
        component.attrs["ONDE_PLANE:PLATE_DIMENSIONS"] = np.array(
            [
                specimen["Length_mm"] * MM,
                specimen["Width_mm"] * MM,
                specimen["Thickness_mm"] * MM,
            ],
            dtype="f8",
        )
        component.attrs["ONDE_COMPONENT:COMPONENT_FRAME"] = np.array(
            _frame(0.0, 0.0, 0.0), dtype="f8"
        )

        # --- coupling --------------------------------------------------
        coupling = f.create_group("coupling")
        _type(coupling, "ONDE_UT_COUPLING")
        # SPEC: R-02, the wedge is the coupling medium; only its longitudinal
        # velocity is known, so both entries carry it.
        coupling.attrs["ONDE_UT_COUPLING:MEDIUM_VELOCITY"] = np.array(
            [wedge_cfg["Velocity_m_s"], wedge_cfg["Velocity_m_s"]], dtype="f8"
        )
        # SPEC: R-03, angles stay in degrees --- the one exception to SI.
        coupling.attrs["ONDE_UT_COUPLING:INCIDENCE_ANGLE"] = float(wedge_cfg["Angle_deg"])

        # --- probe -----------------------------------------------------
        probe = f.create_group("probe")
        _type(probe, "ONDE_UT_PROBE", "ONDE_LINEAR_UT_PROBE")
        probe.attrs.create(
            "ONDE:TYPE_TAGS", ["ONDE_UT_ELEMENTS"], dtype=h5py.string_dtype("utf-8")
        )
        _str_attr(probe, "ONDE:LABEL", probe_cfg["Model"])
        _str_attr(probe, "ONDE_UT_PROBE:MANUFACTURER", probe_cfg["Manufacturer"])
        _str_attr(probe, "ONDE_UT_PROBE:SERIAL_NUMBER", probe_cfg["SerialNumber"])
        # SPEC: R-01, MHz -> Hz.
        probe.attrs["ONDE_UT_PROBE:FREQUENCY"] = probe_cfg["Frequency_MHz"] * MHZ
        probe.attrs["ONDE_UT_PROBE:BANDWIDTH"] = (
            probe_cfg["Bandwidth_pct"] / 100.0 * probe_cfg["Frequency_MHz"] * MHZ
        )
        probe.attrs["ONDE_UT_PROBE:COUPLING"] = coupling.ref
        probe.attrs["ONDE_LINEAR_UT_PROBE:TOTAL_NUMBER_OF_ELEMENTS"] = n_elements
        probe.attrs["ONDE_LINEAR_UT_PROBE:ELEMENT_DIM_MAJOR"] = probe_cfg["ElementWidth_mm"] * MM
        probe.attrs["ONDE_LINEAR_UT_PROBE:ELEMENT_DIM_MINOR"] = probe_cfg["Elevation_mm"] * MM
        probe.attrs["ONDE_LINEAR_UT_PROBE:ELEMENT_PITCH_DIM_MAJOR"] = probe_cfg["Pitch_mm"] * MM

        pitch_m = probe_cfg["Pitch_mm"] * MM
        element_frames = np.zeros((n_elements, 7), dtype="f8")
        for i in range(n_elements):
            element_frames[i] = _frame(i * pitch_m, 0.0, 0.0)
        probe.create_dataset("ONDE_UT_ELEMENTS:FRAME", data=element_frames)
        # SPEC: R-08, shape code 1 = rectangular.
        probe.create_dataset(
            "ONDE_UT_ELEMENTS:SHAPE", data=np.ones(n_elements, dtype="i4")
        )
        sizes = np.zeros((n_elements, 6), dtype="f8")
        sizes[:, 0] = probe_cfg["ElementWidth_mm"] * MM
        sizes[:, 1] = probe_cfg["Elevation_mm"] * MM
        probe.create_dataset("ONDE_UT_ELEMENTS:SIZE", data=sizes)

        # --- trajectory ------------------------------------------------
        trajectory = f.create_group("trajectory")
        _type(trajectory, "ONDE_ACQUISITION_TRAJECTORY", "ONDE_SPATIAL_TRAJECTORY")
        positions = np.zeros((n_positions, 7), dtype="f8")
        for p in range(n_positions):
            # SPEC: R-04, encoder step is millimetres along the scan axis (x).
            scan_mm = encoder["Start_mm"] + p * encoder["Step_mm"]
            positions[p] = _frame(scan_mm * MM, 0.0, 0.0)
        trajectory.create_dataset("ONDE_SPATIAL_TRAJECTORY:TRAJECTORY", data=positions)

        # --- geometric setup -------------------------------------------
        geometry = f.create_group("geometric_setup")
        _type(geometry, "ONDE_GEOMETRIC_SETUP")
        ref_dtype = h5py.special_dtype(ref=h5py.Reference)
        geometry.create_dataset(
            "ONDE_GEOMETRIC_SETUP:COMPONENT", data=np.array([component.ref], dtype=ref_dtype)
        )
        geometry.create_dataset(
            "ONDE_GEOMETRIC_SETUP:PROBE_LIST", data=np.array([probe.ref], dtype=ref_dtype)
        )
        geometry.create_dataset(
            "ONDE_GEOMETRIC_SETUP:ACQUISITION_TRAJECTORY",
            data=np.array([trajectory.ref], dtype=ref_dtype),
        )
        wedge_frame = np.array(
            [_frame(
                wedge_cfg["OffsetFirstElement_mm"] * MM,
                0.0,
                wedge_cfg["HeightFirstElement_mm"] * MM,
            )],
            dtype="f8",
        )
        geometry.create_dataset(
            "ONDE_GEOMETRIC_SETUP:PROBE_COORDINATE_FRAME", data=wedge_frame
        )

        # --- focal laws --------------------------------------------------
        laws = f.create_group("laws")
        law_refs = []
        for beam in beams:
            law = laws.create_group(f"law_{beam['Index']:03d}")
            _type(law, "ONDE_UT_LAW")
            aperture = int(beam["ApertureSize"])
            # SPEC: R-05, UltraVision element numbers are 1-based; ONDE
            # ELEMENT indices are 0-based into the probe element list.
            first = int(beam["FirstElement"]) - 1
            law.create_dataset(
                "ONDE_UT_LAW:PROBE",
                data=np.array([probe.ref] * aperture, dtype=ref_dtype),
            )
            law.create_dataset(
                "ONDE_UT_LAW:ELEMENT",
                data=np.arange(first, first + aperture, dtype="i4"),
            )
            # SPEC: R-01, nanoseconds -> seconds.
            law.create_dataset(
                "ONDE_UT_LAW:DELAY",
                data=np.array(beam["ElementDelays_ns"], dtype="f8") * NS,
            )
            law_refs.append(law.ref)

        # --- phased array setup -------------------------------------------
        pa_setup = f.create_group("phased_array_setup")
        _type(pa_setup, "ONDE_PHASED_ARRAY_SETUP")
        pa_setup.attrs["ONDE_PHASED_ARRAY_SETUP:EMITTER_PROBE"] = probe.ref
        pa_setup.attrs["ONDE_PHASED_ARRAY_SETUP:RECEIVING_PROBE"] = probe.ref
        # SPEC: R-06, a shear-wave wedge inspection is transverse mode.
        _str_attr(pa_setup, "ONDE_PHASED_ARRAY_SETUP:SEQUENCE_ANGLE_MODE", "T")

        # --- ultrasonic setup ---------------------------------------------
        ultrasonic = f.create_group("ultrasonic_setup")
        _type(ultrasonic, "ONDE_ULTRASONIC_SETUP")
        _str_attr(ultrasonic, "ONDE:LABEL", config["UltrasoundSetup"]["Name"])
        # SPEC: R-09, UltraVision Rectification "None" is ONDE "FULL_WAVE"
        # (unrectified RF signal), not a missing value.
        _str_attr(ultrasonic, "ONDE_ULTRASONIC_SETUP:RECTIFICATION", "FULL_WAVE")
        # SPEC: R-01, MHz -> Hz.
        ultrasonic.attrs["ONDE_ULTRASONIC_SETUP:ASCAN_SAMPLE_RATE"] = (
            digitizing["SamplingFrequency_MHz"] * MHZ
        )
        # SPEC: R-10, ASCAN_START is time of the first sample from the pulse,
        # so the wedge delay is already inside UltraVision's AscanStart_us and
        # must NOT be added a second time.  us -> s.
        ultrasonic.create_dataset(
            "ONDE_ULTRASONIC_SETUP:ASCAN_START",
            data=np.full(n_beams, digitizing["AscanStart_us"] * US, dtype="f8"),
        )
        # SPEC: R-11, per-beam gain is the sum of receiver and beam gain, in dB.
        receiver_gain = channel["Receiver"]["Gain_dB"]
        ultrasonic.create_dataset(
            "ONDE_ULTRASONIC_SETUP:GAIN",
            data=np.array([receiver_gain + b["Gain_dB"] for b in beams], dtype="f8"),
        )
        ultrasonic.create_dataset(
            "ONDE_ULTRASONIC_SETUP:TRANSMIT_LAW", data=np.array(law_refs, dtype=ref_dtype)
        )
        ultrasonic.create_dataset(
            "ONDE_ULTRASONIC_SETUP:RECEIVE_LAW", data=np.array(law_refs, dtype=ref_dtype)
        )
        ultrasonic.attrs["ONDE_ULTRASONIC_SETUP:PHASED_ARRAY_SETUP"] = pa_setup.ref

        # --- setup -----------------------------------------------------
        setup = f.create_group("setup")
        _type(setup, "ONDE_SETUP", "ONDE_SETUP_UT")
        setup.attrs["ONDE_SETUP:GEOMETRIC_SETUP"] = np.array([geometry.ref], dtype=ref_dtype)
        setup.attrs["ONDE_SETUP_UT:ULTRASONIC_SETUP"] = np.array(
            [ultrasonic.ref], dtype=ref_dtype
        )

        # --- amplitude dimension ----------------------------------------
        amplitude = f.create_group("amplitude_dimension")
        _type(amplitude, "ONDE_DIMENSION")
        _str_attr(amplitude, "ONDE_DIMENSION:COORDINATE", "AMPLITUDE")
        # SPEC: R-12, raw counts are kept as stored; the conversion to percent
        # of full screen travels as SCALE/OFFSET rather than being applied.
        _str_attr(amplitude, "ONDE_DIMENSION:UNITS", "PERCENT")
        amplitude.attrs["ONDE_DIMENSION:SCALE"] = float(
            digitizing["AmplitudeScale_pct_per_count"]
        )
        amplitude.attrs["ONDE_DIMENSION:OFFSET"] = float(digitizing["AmplitudeOffset_pct"])

        # --- dataset ---------------------------------------------------
        dataset = f.create_group("datasets/ascan")
        _type(dataset, "ONDE_DATASET", "ONDE_DATASET_UT", "ONDE_DATASET_UT_ASCAN")
        _str_attr(dataset, "ONDE:LABEL", channel["Name"])
        _str_attr(dataset, "ONDE_DATASET:OPERATOR", config["Operator"])
        _str_attr(dataset, "ONDE_DATASET:DATE_AND_TIME", config["AcquisitionDate"])
        dataset.attrs["ONDE_DATASET:SETUP"] = setup.ref
        dataset.attrs["ONDE_DATASET:AMPLITUDE_DIMENSION"] = amplitude.ref
        # SPEC: R-13, dataframe order is [position, beam, sample] --- the same
        # order UltraVision stores, so no transpose is needed.
        dataset.create_dataset(
            "ONDE_DATASET:DATA",
            data=uv.ascans,
            compression="gzip",
            compression_opts=3,
            chunks=(1, uv.ascans.shape[1], uv.ascans.shape[2]),
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", help="input .uvdata file")
    parser.add_argument("target", help="output .onde file")
    args = parser.parse_args()

    uv = read(args.source)
    write_onde(uv, args.target)
    size_mb = os.path.getsize(args.target) / 1e6
    print(f"wrote {args.target} ({size_mb:.1f} MB) from {uv!r}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
