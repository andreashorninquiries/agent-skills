"""Acceptance tests for the UltraVision -> ONDE converter.

Each test is named after the requirement in artifacts/SPEC.md that it proves,
so a failure tells you which line of the spec the code broke rather than which
line of Python it broke.

These tests exist because conformance is not correctness. The checker in
onde_check/ verifies that the file obeys the published structure of ONDE; it
cannot tell you that a pitch of 0.6 should have been 0.0006, because HDF5
stores no units. Everything below is a claim the specification makes that only
an executable check can hold you to.
"""

from __future__ import annotations

import numpy as np
import pytest

from conftest import deref, find, one
from onde_check import validate_file

MM = 1e-3
US = 1e-6
NS = 1e-9
MHZ = 1e6


# --- structure --------------------------------------------------------


def test_file_is_conformant(onde):
    """The file obeys the published ONDE structure. Necessary, not sufficient."""
    report = validate_file(onde.filename)
    assert report.ok, "\n" + report.render()


def test_root_identifies_the_format(onde):
    assert onde.attrs["ONDE:FILETYPE"] == "ONDE_UT"
    assert str(onde.attrs["ONDE:VERSION"]).startswith("0.9")


# --- R-01  SI units ----------------------------------------------------


def test_r01_probe_frequency_in_hertz(onde, uv):
    probe = one(onde, "ONDE_LINEAR_UT_PROBE")
    expected = uv.config["Probe"]["Frequency_MHz"] * MHZ
    actual = float(probe.attrs["ONDE_UT_PROBE:FREQUENCY"])
    assert actual == pytest.approx(expected), (
        f"FREQUENCY is {actual}; ONDE requires hertz, so 5 MHz is 5000000.0, not 5.0"
    )


def test_r01_element_pitch_in_metres(onde, uv):
    probe = one(onde, "ONDE_LINEAR_UT_PROBE")
    expected = uv.config["Probe"]["Pitch_mm"] * MM
    actual = float(probe.attrs["ONDE_LINEAR_UT_PROBE:ELEMENT_PITCH_DIM_MAJOR"])
    assert actual == pytest.approx(expected), (
        f"pitch is {actual}; UltraVision reports millimetres, ONDE requires metres"
    )


def test_r01_plate_dimensions_in_metres(onde, uv):
    plane = one(onde, "ONDE_PLANE")
    specimen = uv.config["Specimen"]
    expected = np.array(
        [specimen["Length_mm"], specimen["Width_mm"], specimen["Thickness_mm"]]
    ) * MM
    np.testing.assert_allclose(plane.attrs["ONDE_PLANE:PLATE_DIMENSIONS"], expected)


def test_r01_sample_rate_in_hertz(onde, uv):
    setup = one(onde, "ONDE_ULTRASONIC_SETUP")
    expected = uv.config["Digitizing"]["SamplingFrequency_MHz"] * MHZ
    assert float(setup.attrs["ONDE_ULTRASONIC_SETUP:ASCAN_SAMPLE_RATE"]) == pytest.approx(expected)


def test_r01_focal_law_delays_in_seconds(onde, uv):
    laws = find(onde, "ONDE_UT_LAW")
    assert laws, "no ONDE_UT_LAW groups found"
    delays = np.concatenate([law["ONDE_UT_LAW:DELAY"][:] for law in laws])
    assert delays.max() < 1e-3, (
        f"largest delay is {delays.max()}; a focal law delay is a few microseconds "
        "at most, so a value in the thousands means nanoseconds were passed "
        "through unconverted"
    )
    source = np.array(uv.beams[0]["ElementDelays_ns"]) * NS
    np.testing.assert_allclose(laws[0]["ONDE_UT_LAW:DELAY"][:], source, rtol=1e-9)


# --- R-03  angles stay in degrees --------------------------------------


def test_r03_incidence_angle_stays_in_degrees(onde, uv):
    coupling = one(onde, "ONDE_UT_COUPLING")
    expected = uv.config["Wedge"]["Angle_deg"]
    actual = float(coupling.attrs["ONDE_UT_COUPLING:INCIDENCE_ANGLE"])
    assert actual == pytest.approx(expected), (
        f"INCIDENCE_ANGLE is {actual}; ONDE keeps angles in degrees even though "
        "every other quantity is SI"
    )


# --- R-04  trajectory ---------------------------------------------------


def test_r04_trajectory_matches_the_encoder(onde, uv):
    trajectory = one(onde, "ONDE_SPATIAL_TRAJECTORY")
    positions = trajectory["ONDE_SPATIAL_TRAJECTORY:TRAJECTORY"][:]
    encoder = uv.config["Scan"]["Encoder"]
    n_expected = uv.ascans.shape[0]

    assert positions.shape == (n_expected, 7), (
        f"trajectory is {positions.shape}; expected one 7-value frame per "
        f"dataframe, i.e. ({n_expected}, 7)"
    )
    step = np.diff(positions[:, 0])
    np.testing.assert_allclose(step, encoder["Step_mm"] * MM, rtol=1e-9)
    np.testing.assert_allclose(positions[0, :3], [encoder["Start_mm"] * MM, 0.0, 0.0])


def test_r07_trajectory_quaternions_are_unit_length(onde):
    trajectory = one(onde, "ONDE_SPATIAL_TRAJECTORY")
    quaternions = trajectory["ONDE_SPATIAL_TRAJECTORY:TRAJECTORY"][:, 3:]
    norms = np.linalg.norm(quaternions, axis=1)
    np.testing.assert_allclose(norms, 1.0, atol=1e-9)


# --- R-05  element numbering -------------------------------------------


def test_r05_element_indices_are_zero_based(onde, uv):
    laws = find(onde, "ONDE_UT_LAW")
    all_indices = np.concatenate([law["ONDE_UT_LAW:ELEMENT"][:] for law in laws])
    n_elements = uv.config["Probe"]["ElementQty"]

    assert all_indices.min() == 0, (
        f"lowest element index is {all_indices.min()}; UltraVision numbers "
        "elements from 1 and ONDE indexes from 0, so element 1 becomes index 0"
    )
    expected_max = max(b["LastElement"] for b in uv.beams) - 1
    assert all_indices.max() == expected_max, (
        f"highest element index is {all_indices.max()}; the highest element "
        f"driven by any beam is {expected_max + 1} (1-based), which is index "
        f"{expected_max}"
    )
    assert all_indices.max() <= n_elements - 1, (
        f"element index {all_indices.max()} is past the end of a "
        f"{n_elements}-element probe"
    )

    first_beam = uv.beams[0]
    expected = np.arange(
        first_beam["FirstElement"] - 1,
        first_beam["FirstElement"] - 1 + first_beam["ApertureSize"],
    )
    np.testing.assert_array_equal(laws[0]["ONDE_UT_LAW:ELEMENT"][:], expected)


def test_r05_aperture_size_is_preserved(onde, uv):
    laws = find(onde, "ONDE_UT_LAW")
    assert len(laws) == len(uv.beams)
    for law, beam in zip(laws, uv.beams):
        assert law["ONDE_UT_LAW:ELEMENT"].shape[0] == beam["ApertureSize"]


# --- R-10  A-scan start -------------------------------------------------


def test_r10_ascan_start_is_not_double_counted(onde, uv):
    setup = one(onde, "ONDE_ULTRASONIC_SETUP")
    start = np.atleast_1d(setup["ONDE_ULTRASONIC_SETUP:ASCAN_START"][:])
    expected = uv.config["Digitizing"]["AscanStart_us"] * US
    wedge = uv.beams[0]["WedgeDelay_ns"] * NS

    np.testing.assert_allclose(start, expected, rtol=1e-9, err_msg=(
        f"ASCAN_START is {start[0]}; expected {expected}. UltraVision's "
        f"AscanStart_us already contains the wedge delay ({wedge} s) --- adding "
        "it again shifts every indication deeper into the part."
    ))


# --- R-11  gain ----------------------------------------------------------


def test_r11_gain_is_per_beam(onde, uv):
    setup = one(onde, "ONDE_ULTRASONIC_SETUP")
    gain = setup["ONDE_ULTRASONIC_SETUP:GAIN"][:]
    receiver = uv.config["Channels"][0]["Receiver"]["Gain_dB"]
    expected = np.array([receiver + b["Gain_dB"] for b in uv.beams])

    assert gain.shape == (len(uv.beams),), (
        f"GAIN has shape {gain.shape}; ONDE stores one value per A-scan, and "
        f"this acquisition has {len(uv.beams)} beams per dataframe"
    )
    np.testing.assert_allclose(gain, expected, rtol=1e-9)


# --- R-12  amplitude scaling ---------------------------------------------


def test_r12_amplitude_scale_travels_with_the_data(onde, uv):
    dataset = one(onde, "ONDE_DATASET_UT_ASCAN")
    assert "ONDE_DATASET:AMPLITUDE_DIMENSION" in dataset.attrs, (
        "raw counts are meaningless without AMPLITUDE_DIMENSION; an analysis "
        "tool has no way back to percent of full screen"
    )
    dimension = deref(onde, dataset.attrs["ONDE_DATASET:AMPLITUDE_DIMENSION"])
    expected = uv.config["Digitizing"]["AmplitudeScale_pct_per_count"]
    assert float(dimension.attrs["ONDE_DIMENSION:SCALE"]) == pytest.approx(expected)


# --- R-13  the data itself ------------------------------------------------


def test_r13_data_shape_is_dataframe_ascan_time(onde, uv):
    dataset = one(onde, "ONDE_DATASET_UT_ASCAN")
    data = dataset["ONDE_DATASET:DATA"]
    assert data.shape == uv.ascans.shape, (
        f"DATA is {data.shape}; ONDE orders A-scan data as "
        f"[N_DF, N_Ascan, N_Time] = {uv.ascans.shape}"
    )


def test_r13_data_is_lossless(onde, uv):
    dataset = one(onde, "ONDE_DATASET_UT_ASCAN")
    data = dataset["ONDE_DATASET:DATA"][:]
    np.testing.assert_array_equal(data, uv.ascans, err_msg=(
        "sample values changed during conversion; the raw A-scans must survive "
        "the round trip bit for bit"
    ))


def test_r13_dataset_points_back_at_its_setup(onde):
    dataset = one(onde, "ONDE_DATASET_UT_ASCAN")
    setup = deref(onde, dataset.attrs["ONDE_DATASET:SETUP"])
    chain = [t.decode() if isinstance(t, bytes) else t for t in setup.attrs["ONDE:TYPE"]]
    assert chain[-1] == "ONDE_SETUP_UT"
